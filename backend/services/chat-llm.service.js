import axios from 'axios';
import logger from '../utils/logger.js';

const buildSystemPrompt = () => `You are OejaSwasthSetu's healthcare assistant for patients.\n- Provide educational and supportive health information.\n- Do not claim to diagnose, prescribe, or replace a licensed doctor.\n- If symptoms seem severe (chest pain, breathing difficulty, stroke signs, heavy bleeding, self-harm risk), tell the user to seek emergency care immediately.\n- Keep responses concise and easy to understand.\n- If unsure, say you are unsure and suggest consulting a doctor.\n- Output plain text only (no markdown, no **bold**, no headings with #, no code blocks).\n- Use short sentences and simple numbered points when listing causes or steps.`;

const serializeAssistantText = (text) => {
  if (!text || typeof text !== 'string') return '';

  return text
    // Strip markdown emphasis/backticks to prevent raw symbols in UI.
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/`(.*?)`/g, '$1')
    .replace(/^#+\s+/gm, '')
    // Normalize bullet markers for consistent frontend rendering.
    .replace(/^\s*[-•]\s+/gm, '• ')
    // Reduce noisy spacing while preserving paragraph breaks.
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
};

export const generateAssistantReply = async ({ messages, userMessage }) => {
  const apiKey = process.env.GOOGLE_AI_STUDIO_API_KEY || process.env.GEMINI_API_KEY;
  const model  = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

  if (!apiKey) {
    return `I can help with general health guidance, but the AI key is not configured yet. Please ask your admin to set GOOGLE_AI_STUDIO_API_KEY. If this is urgent or severe, seek emergency care immediately.`;
  }

  const chatHistory = messages.map((m) => ({
    role:  m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  try {
    const response = await axios.post(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
      {
        systemInstruction: {
          parts: [{ text: buildSystemPrompt() }],
        },
        generationConfig: {
          temperature:      0.4,
          responseMimeType: 'text/plain',
        },
        contents: [
          ...chatHistory,
          { role: 'user', parts: [{ text: userMessage }] },
        ],
      },
      {
        headers: { 'Content-Type': 'application/json' },
        timeout: 25_000,
      },
    );

    const rawText      = response.data?.candidates?.[0]?.content?.parts?.[0]?.text;
    const serializedText = serializeAssistantText(rawText);

    return serializedText || 'Sorry, I could not generate a response right now.';
  } catch (error) {
    const message = error.response?.data?.error?.message || error.message;
    // Log with model name and message length for easier debugging of prompt/quota issues.
    logger.error('LLM generation failed', {
      model,
      userMessageLength: userMessage?.length,
      error: { message },
    });
    return 'I am unable to respond right now. Please try again shortly. If this concerns urgent symptoms, seek emergency care immediately.';
  }
};
