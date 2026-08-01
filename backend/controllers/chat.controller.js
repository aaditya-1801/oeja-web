import Patient from '../models/Patient.js';
import ChatSession from '../models/ChatSession.js';
import ChatMessage from '../models/ChatMessage.js';
import { generateAssistantReply } from '../services/chat-llm.service.js';
import logger from '../utils/logger.js';

const clientMessage = (err) =>
  process.env.NODE_ENV === 'production' ? 'Internal Server Error' : err.message;

const maxMessagesPerSession   = Number(process.env.CHAT_MAX_MESSAGES_PER_SESSION || 200);
const closedSessionKeepMessages = Number(process.env.CHAT_CLOSED_KEEP_MESSAGES || 20);

const getPatientProfile = async (userId) => {
  return Patient.findOne({ user: userId });
};

const buildSessionSummary = (messages) => {
  const patientMessages   = messages.filter((m) => m.sender === 'patient');
  const assistantMessages = messages.filter((m) => m.sender === 'assistant');

  const firstPatient  = patientMessages[0]?.content || 'No patient question captured.';
  const lastAssistant = assistantMessages[assistantMessages.length - 1]?.content || 'No assistant response captured.';

  const compact = (text) => text.replace(/\s+/g, ' ').trim().slice(0, 200);
  return `Patient asked: ${compact(firstPatient)} | Last guidance: ${compact(lastAssistant)}`;
};

const enforceSessionMessageLimit = async (sessionId, keepCount) => {
  if (!keepCount || keepCount <= 0) return 0;

  const total = await ChatMessage.countDocuments({ session: sessionId });
  if (total <= keepCount) return 0;

  const overflow = total - keepCount;
  const oldest   = await ChatMessage.find({ session: sessionId })
    .sort({ createdAt: 1 })
    .limit(overflow)
    .select('_id')
    .lean();

  if (!oldest.length) return 0;

  await ChatMessage.deleteMany({ _id: { $in: oldest.map((m) => m._id) } });
  return overflow;
};

export const startChatSession = async (req, res) => {
  try {
    const patient = await getPatientProfile(req.user._id);
    if (!patient) {
      return res.status(404).json({ message: 'Patient profile not found' });
    }

    const existingActiveSession = await ChatSession.findOne({
      patient: patient._id,
      status:  'active',
    }).sort({ updatedAt: -1 });

    if (existingActiveSession) {
      return res.status(200).json({ session: existingActiveSession });
    }

    const session     = await ChatSession.create({ patient: patient._id });

    const welcomeText = 'Hi, I am your OejaSwasthSetu assistant. You can ask me general health questions. For emergencies, please call local emergency services immediately.';
    await ChatMessage.create({
      session: session._id,
      sender:  'assistant',
      content: welcomeText,
    });

    session.totalMessages = 1;
    await session.save();

    return res.status(201).json({ session });
  } catch (error) {
    logger.error('startChatSession failed', { userId: req.user?._id, error });
    return res.status(500).json({ message: clientMessage(error) });
  }
};

export const sendChatMessage = async (req, res) => {
  try {
    const { sessionId } = req.params;
    const { message }   = req.body;

    if (!message || typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({ message: 'Message is required' });
    }

    const patient = await getPatientProfile(req.user._id);
    if (!patient) {
      return res.status(404).json({ message: 'Patient profile not found' });
    }

    const session = await ChatSession.findOne({
      _id:     sessionId,
      patient: patient._id,
      status:  'active',
    });

    if (!session) {
      return res.status(404).json({ message: 'Active chat session not found' });
    }

    const patientMessage = await ChatMessage.create({
      session: session._id,
      sender:  'patient',
      content: message.trim(),
    });

    const previousMessages = await ChatMessage.find({ session: session._id })
      .sort({ createdAt: -1 })
      .limit(12)
      .lean();

    const formattedHistory = previousMessages
      .reverse()
      .filter((m) => ['patient', 'assistant'].includes(m.sender))
      .map((m) => ({
        role:    m.sender === 'patient' ? 'user' : 'assistant',
        content: m.content,
      }));

    // generateAssistantReply handles its own errors internally and always returns
    // a safe fallback string — it does not throw. The outer try-catch here still
    // handles unexpected DB or network errors.
    const assistantReply = await generateAssistantReply({
      messages:    formattedHistory,
      userMessage: message.trim(),
    });

    const assistantMessage = await ChatMessage.create({
      session: session._id,
      sender:  'assistant',
      content: assistantReply,
    });

    await enforceSessionMessageLimit(session._id, maxMessagesPerSession);

    const currentTotal = await ChatMessage.countDocuments({ session: session._id });

    session.lastMessageAt  = new Date();
    session.totalMessages  = currentTotal;
    await session.save();

    return res.status(201).json({
      patientMessage,
      assistantMessage,
    });
  } catch (error) {
    logger.error('sendChatMessage failed', { userId: req.user?._id, sessionId: req.params.sessionId, error });
    return res.status(500).json({ message: clientMessage(error) });
  }
};

export const getChatHistory = async (req, res) => {
  try {
    const { sessionId } = req.params;

    const patient = await getPatientProfile(req.user._id);
    if (!patient) {
      return res.status(404).json({ message: 'Patient profile not found' });
    }

    const session = await ChatSession.findOne({ _id: sessionId, patient: patient._id });
    if (!session) {
      return res.status(404).json({ message: 'Chat session not found' });
    }

    const messages = await ChatMessage.find({ session: session._id }).sort({ createdAt: 1 });

    return res.status(200).json({ session, messages });
  } catch (error) {
    logger.error('getChatHistory failed', { userId: req.user?._id, sessionId: req.params.sessionId, error });
    return res.status(500).json({ message: clientMessage(error) });
  }
};

export const closeChatSession = async (req, res) => {
  try {
    const { sessionId } = req.params;

    const patient = await getPatientProfile(req.user._id);
    if (!patient) {
      return res.status(404).json({ message: 'Patient profile not found' });
    }

    const session = await ChatSession.findOne({
      _id:     sessionId,
      patient: patient._id,
      status:  'active',
    });

    if (!session) {
      return res.status(404).json({ message: 'Active chat session not found' });
    }

    const recentMessages = await ChatMessage.find({ session: session._id })
      .sort({ createdAt: -1 })
      .limit(Math.max(5, closedSessionKeepMessages))
      .lean();

    const orderedRecentMessages = recentMessages.reverse();

    session.status        = 'closed';
    session.summary       = buildSessionSummary(orderedRecentMessages);
    session.totalMessages = await ChatMessage.countDocuments({ session: session._id });
    await session.save();

    await enforceSessionMessageLimit(session._id, closedSessionKeepMessages);

    return res.status(200).json({ message: 'Chat session closed', session });
  } catch (error) {
    logger.error('closeChatSession failed', { userId: req.user?._id, sessionId: req.params.sessionId, error });
    return res.status(500).json({ message: clientMessage(error) });
  }
};
