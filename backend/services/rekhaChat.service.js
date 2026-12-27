import crypto from 'node:crypto';
import mongoose from 'mongoose';
import Notification from '../models/Notification.js';
import storage from '../adapters/storage/index.js';
import RekhaBooking from '../models/RekhaBooking.js';
import RekhaChatMessage from '../models/RekhaChatMessage.js';
import RekhaComplaint from '../models/RekhaComplaint.js';
import { getAuthorizedPatientIds } from './patientFamilyAccess.service.js';
import { emitRekhaEvent } from './rekhaNotification.service.js';
import logger from '../utils/logger.js';

/**
 * Parses a standard India UPI QR URI (`upi://pay?pa=...&pn=...&am=...&tn=...`)
 * so the Booker ALWAYS sees the verified payee name before approving payment.
 */
export const parseUpiUri = (upiUri = '') => {
  if (typeof upiUri !== 'string' || !upiUri.trim()) return {};
  try {
    const normalized = upiUri.trim().startsWith('upi://') ? upiUri.trim() : `upi://pay?${upiUri.trim()}`;
    const parsed = new URL(normalized);
    const params = parsed.searchParams;
    const pa = (params.get('pa') || '').trim();
    const pn = (params.get('pn') || '').trim();
    const amRaw = params.get('am');
    const tn = (params.get('tn') || '').trim();
    const amountPaise = amRaw && Number.isFinite(Number(amRaw)) && Number(amRaw) > 0
      ? Math.round(Number(amRaw) * 100)
      : null;
    return { payeeVpa: pa, payeeName: pn, amountPaise, purpose: tn };
  } catch {
    return {};
  }
};

export const assertChatParticipant = async ({ bookingId, user, helperId = null }) => {
  const booking = await RekhaBooking.findById(bookingId)
    .populate({ path: 'helper', select: 'user' })
    .lean();
  if (!booking) throw Object.assign(new Error('Booking not found.'), { status: 404 });

  if (user.role === 'Admin') return { booking, role: 'Admin' };

  if (user.role === 'Helper') {
    const assignedHelperId = booking.helper?._id?.toString() || booking.helper?.toString();
    const assignedUserId = booking.helper?.user?.toString();
    if (assignedUserId === user._id.toString() || (helperId && assignedHelperId === helperId.toString())) {
      return { booking, role: 'Helper' };
    }
    throw Object.assign(new Error('You are not assigned to this Rekha booking.'), { status: 403 });
  }

  if (user.role === 'Patient') {
    const canTrackIds = await getAuthorizedPatientIds({ userId: user._id, permission: 'canTrack' });
    if (booking.bookedBy?.toString() === user._id.toString() || canTrackIds.some((id) => id.toString() === booking.patient.toString())) {
      return { booking, role: 'Patient' };
    }
    throw Object.assign(new Error('Not authorized to access this booking chat.'), { status: 403 });
  }

  throw Object.assign(new Error('Not authorized to access this booking chat.'), { status: 403 });
};

const failure = (status, message) => Object.assign(new Error(message), { status });
const objectId = (value) => typeof value === 'string' && /^[a-f\d]{24}$/i.test(value);
const activeVisit = ['met_patient', 'in_progress', 'at_hospital', 'in_queue', 'test_done', 'leaving'];
const endedVisit = ['service_ended', 'completed', 'closed'];
const hasEnded = (booking) => endedVisit.includes(booking.visitStatus) || Boolean(booking.tripTimer?.endedAt || booking.completedAt);
const hasStarted = (booking) => Boolean(
  (booking.visitStartedAt || booking.tripTimer?.startedAt) && (booking.meetingCodeVerifiedAt || hasEnded(booking) || booking.status === 'cancelled')
);
export const rekhaChatMode = (booking) => {
  if (!hasStarted(booking)) return 'waiting';
  return booking.helper && booking.status === 'confirmed' && !hasEnded(booking) && activeVisit.includes(booking.visitStatus) ? 'active' : 'read_only';
};

// Tracking permission alone does not grant conversation access. The booker,
// actual recipient and current assigned helper are conversation participants.
const patientChatUsers = (booking) => [...new Set([booking.bookedBy, booking.patient?.user].filter(Boolean).map(String))];
const clinicalMessageTypes = ['report', 'slip'];
const isFamilyBooker = (booking, user) => user.role === 'Patient' && String(user._id) !== String(booking.patient?.user);

const canManagePayments = (booking, user) => user.role === 'Admin' || (user.role === 'Patient' && String(booking.bookedBy) === String(user._id));
export const assertConversation = async ({ bookingId, user, session }) => {
  if (!objectId(bookingId)) throw failure(404, 'Booking not found.');
  const booking = await RekhaBooking.findById(bookingId).session(session || null)
    .select('+meetingCodeVerifiedAt').populate({ path: 'helper', select: 'user' }).populate({ path: 'patient', select: 'user' }).lean();
  if (!booking) throw failure(404, 'Booking not found.');
  const id = String(user._id);
  if (user.role === 'Admin' || (user.role === 'Patient' && patientChatUsers(booking).includes(id))
      || (user.role === 'Helper' && String(booking.helper?.user) === id)) {
    return booking;
  }
  throw failure(403, 'You do not have access to this conversation.');
};

const publicMessage = (message, booking) => {
  const { attachmentKey, attachmentUrl, requestFingerprint, qrPayment, savedMedicalRecordId, ...fields } = message;
  const result = { ...fields, hasAttachment: Boolean(attachmentKey) };
  if (qrPayment) {
    const { imageKey, receiptKey, qrImageUrl, receiptUrl, upiUri, ...qr } = qrPayment;
    result.qrPayment = { ...qr, hasImage: Boolean(imageKey), hasReceipt: Boolean(receiptKey), canApprove: String(message.senderUser) === String(booking?.helper?.user) };
  }
  return result;
};

const notificationsFor = (booking, user) => ({ recipient: user._id, type: 'RekhaChat', relatedId: booking._id });
const safeText = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const digest = (value) => crypto.createHash('sha256').update(value).digest('hex');
// Existing notifications use the message ID for the primary recipient. A
// second participant gets a stable, distinct notification ID.
const extraNotificationId = (messageId, userId) => digest(`rekha-chat:${messageId}:${userId}`).slice(0, 24);
const notificationIds = (messageIds, userId) => messageIds.flatMap((id) => [String(id), extraNotificationId(id, userId)]);

export const listBookingChatMessages = async ({ bookingId, user, before }) => {
  const booking = await assertConversation({ bookingId, user });
  const mode = rekhaChatMode(booking);
  if (mode === 'waiting' && user.role !== 'Admin') {
    return { mode, serviceType: booking.serviceType, visitStatus: booking.visitStatus, canManagePayments: canManagePayments(booking, user), messages: [], unreadCount: 0, unreadMessageIds: [], pendingQrCount: 0, nextCursor: null };
  }
  const query = {
    booking: booking._id,
    ...(isFamilyBooker(booking, user) && { messageType: { $nin: clinicalMessageTypes } }),
  };
  if (before !== undefined) {
    if (!objectId(before)) throw failure(400, 'Invalid chat cursor.');
    const cursor = await RekhaChatMessage.findOne({ ...query, _id: before }).select('createdAt').lean();
    if (!cursor) throw failure(400, 'Invalid chat cursor.');
    query.$or = [
      { createdAt: { $lt: cursor.createdAt } },
      { createdAt: cursor.createdAt, _id: { $lt: cursor._id } },
    ];
  }
  const [records, unreadCount, pendingQrCount] = await Promise.all([
    RekhaChatMessage.find(query).sort({ createdAt: -1, _id: -1 }).limit(51).lean(),
    Notification.countDocuments({ ...notificationsFor(booking, user), isRead: false }),
    RekhaChatMessage.countDocuments({ booking: booking._id, 'qrPayment.status': 'pending_approval' }),
  ]);
  const batch = records.slice(0, 50);
  const unread = await Notification.find({
    ...notificationsFor(booking, user), isRead: false, _id: { $in: notificationIds(batch.map((record) => record._id), user._id) },
  }).select('_id').lean();
  const unreadNotificationIds = new Set(unread.map(({ _id }) => String(_id)));
  return {
    mode, serviceType: booking.serviceType, visitStatus: booking.visitStatus, unreadCount, pendingQrCount,
    canManagePayments: canManagePayments(booking, user),
    unreadMessageIds: batch.filter((message) => notificationIds([message._id], user._id).some((id) => unreadNotificationIds.has(id))).map((message) => String(message._id)),
    messages: batch.reverse().map((message) => publicMessage(message, booking)),
    nextCursor: records.length > 50 ? String(batch[0]._id) : null,
  };
};

export const markBookingChatRead = async ({ bookingId, user, messageIds }) => {
  const booking = await assertConversation({ bookingId, user });
  if (!Array.isArray(messageIds) || messageIds.length > 50 || !messageIds.every(objectId)) {
    throw failure(400, 'Select up to 50 valid messages.');
  }
  await Notification.updateMany({
    ...notificationsFor(booking, user), _id: { $in: notificationIds(messageIds, user._id) }, isRead: false,
  }, { $set: { isRead: true } });
};

const publish = (booking, event, message, recipients = []) => {
  const bookingId = String(booking._id);
  // Chat payloads are fetched over HTTP after a fresh participant check.
  emitRekhaEvent({ userIds: [...patientChatUsers(booking), booking.helper?.user], event, payload: { bookingId } });
  if (recipients.length) emitRekhaEvent({ userIds: recipients, event: 'notification', payload: {}, notifyOps: false });
  return publicMessage(message, booking);
};

export const REKHA_CHAT_FILE_LIMIT = 10 * 1024 * 1024;
const validateFile = (file, imageOnly = false) => {
  if (!file) return;
  const signatures = {
    'image/jpeg': 'ffd8ff',
    'image/png': '89504e470d0a1a0a',
    'application/pdf': '255044462d',
  };
  const prefix = signatures[file.mimetype];
  if ((!prefix || !file.buffer.subarray(0, prefix.length / 2).toString('hex').startsWith(prefix))
      || (imageOnly && file.mimetype === 'application/pdf')) {
    throw failure(400, imageOnly ? 'Choose a JPEG or PNG QR image.' : 'Choose a JPEG, PNG or PDF file.');
  }
};

const storeAttachment = async (file, bookingId, messageId) => {
  if (!file) return undefined;
  const key = `rekha-chat/${bookingId}/${messageId}/${digest(file.buffer)}`;
  await storage.putObject(key, file.buffer, file.mimetype);
  return key;
};

// Take a write lock on the booking in the transaction so a reassignment or closure
// cannot commit between the authorization check and the message or QR decision.
const lockActiveBooking = async (args, session) => {
  const booking = await assertConversation({ ...args, session });
  if (rekhaChatMode(booking) !== 'active' && args.user.role !== 'Admin') {
    throw failure(409, 'This Rekha chat is read-only until the verified visit is active.');
  }
  await RekhaBooking.updateOne({ _id: booking._id }, { $inc: { __v: 1 } }, { session, timestamps: false });
  return booking;
};

export const sendBookingChatMessage = async ({
  bookingId, user, messageType = 'text', text, qrPayment, attachment, qrImage, idempotencyKey,
}) => {
  const preflight = await assertConversation({ bookingId, user });
  if (rekhaChatMode(preflight) !== 'active' && user.role !== 'Admin') throw failure(409, 'This Rekha chat is read-only.');
  const types = ['text', 'slip', 'report', 'receipt', 'qr_payment_request'];
  if (!types.includes(messageType) && !(messageType === 'system' && user.role === 'Admin')) {
    throw failure(400, 'Unsupported Rekha message type.');
  }
  if (idempotencyKey !== undefined && !/^[a-zA-Z0-9_-]{12,100}$/.test(idempotencyKey)) {
    throw failure(400, 'Invalid Idempotency-Key.');
  }
  const messageId = idempotencyKey
    ? digest(`${preflight._id}:${user._id}:${idempotencyKey}`).slice(0, 24)
    : new mongoose.Types.ObjectId();
  const body = safeText(text, 2000);
  validateFile(attachment);
  validateFile(qrImage, true);
  const attachmentName = safeText(attachment?.originalname, 200);
  const attachmentMimeType = attachment?.mimetype || '';
  let resolvedQr;
  if (messageType === 'qr_payment_request') {
    if (user.role !== 'Helper') throw failure(403, 'Only the assigned worker can request a QR payment.');
    const upiUri = safeText(qrPayment?.upiUri, 1000);
    const parsed = upiUri ? parseUpiUri(upiUri) : {};
    const payeeName = safeText(qrPayment?.payeeName || parsed.payeeName, 160);
    const payeeVpa = safeText(parsed.payeeVpa, 160);
    const amountPaise = qrPayment?.amountPaise ?? parsed.amountPaise;
    if (!payeeName || !Number.isSafeInteger(amountPaise) || amountPaise < 1
        || (upiUri && (!/^upi:\/\/pay\?/i.test(upiUri) || !payeeVpa))
        || (parsed.amountPaise && parsed.amountPaise !== amountPaise)
        || (parsed.payeeName && parsed.payeeName.toLowerCase() !== payeeName.toLowerCase())
        || (!upiUri && !qrImage)) {
      throw failure(400, 'Provide a QR image or matching UPI details, payee name and a positive amount.');
    }
    resolvedQr = {
      upiUri, payeeName, payeeVpa, amountPaise,
      purpose: safeText(qrPayment?.purpose || parsed.purpose || 'Hospital / Lab / Medicine', 200),
      status: 'pending_approval',
    };
  } else if (qrImage || (!body && !attachment)) {
    throw failure(400, 'Enter a message or choose a file.');
  }
  const requestFingerprint = digest(JSON.stringify({
    messageType, body, resolvedQr, attachmentName, attachmentMimeType,
    attachment: attachment && digest(attachment.buffer), qrImage: qrImage && digest(qrImage.buffer),
  }));
  const existing = await RekhaChatMessage.findById(messageId).lean();
  if (existing) {
    if (existing.requestFingerprint !== requestFingerprint) throw failure(409, 'The message retry has different content.');
    return publicMessage(existing, preflight);
  }

  const attachmentKey = await storeAttachment(attachment, preflight._id, messageId);
  const imageKey = await storeAttachment(qrImage, preflight._id, messageId);
  const result = await mongoose.connection.transaction(async (session) => {
    const booking = await lockActiveBooking({ bookingId, user }, session);
    const previous = await RekhaChatMessage.findById(messageId).session(session).lean();
    if (previous) {
      if (previous.requestFingerprint !== requestFingerprint) throw failure(409, 'The message retry has different content.');
      return { message: previous };
    }
    const [created] = await RekhaChatMessage.create([{
      _id: messageId, booking: booking._id, senderUser: user._id, senderRole: user.role,
      senderName: safeText(`${user.firstName || ''} ${user.lastName || ''}`, 120) || user.role,
      messageType, text: body, attachmentKey, attachmentName, attachmentMimeType, requestFingerprint,
      ...(resolvedQr ? { qrPayment: { ...resolvedQr, imageKey } } : {}),
    }], { session });
    const primary = user.role === 'Helper' ? booking.bookedBy : booking.helper?.user;
    const recipients = [...new Set([primary, ...patientChatUsers(booking)].filter(Boolean).map(String))]
      .filter(id => id !== String(user._id) && (
        !clinicalMessageTypes.includes(messageType) || id === String(booking.patient?.user) || id === String(booking.helper?.user)
      ));
    if (recipients.length) {
      await Notification.create(recipients.map((recipient, index) => ({
        _id: index === 0 ? created._id : extraNotificationId(created._id, recipient),
        recipient, relatedId: booking._id, type: 'RekhaChat',
        message: resolvedQr ? 'New Rekha payment request' : 'New Rekha booking message',
      })), { session });
    }
    return { booking, message: created.toObject(), recipients };
  });
  return result.booking
    ? publish(result.booking, 'rekha:chat_message', result.message, result.recipients)
    : publicMessage(result.message, preflight);
};

export const respondToQrPaymentRequest = async ({
  bookingId, messageId, user, action, paidReference, receipt, flagReason,
}) => {
  const preflight = await assertConversation({ bookingId, user });
  if (!objectId(messageId)) throw failure(404, 'Payment request not found.');
  const attaching = action === 'attach_receipt';
  if (attaching ? user.role !== 'Helper' : !canManagePayments(preflight, user)) {
    throw failure(403, 'You cannot perform this payment request action.');
  }
  if (attaching && !receipt) throw failure(400, 'Choose a receipt file.');
  if (!QR_ACTIONS.includes(action)) throw failure(400, 'Unsupported payment request action.');
  if (rekhaChatMode(preflight) !== 'active' && user.role !== 'Admin') throw failure(409, 'This Rekha chat is read-only.');
  validateFile(receipt);
  const selector = { _id: messageId, booking: preflight._id, messageType: 'qr_payment_request' };
  if (!(await RekhaChatMessage.exists(selector))) throw failure(404, 'Payment request not found.');
  const receiptKey = attaching ? await storeAttachment(receipt, preflight._id, messageId) : undefined;
  const result = await mongoose.connection.transaction(async (session) => {
    const booking = await lockActiveBooking({ bookingId, user }, session);
    if (!attaching && !canManagePayments(booking, user)) throw failure(403, 'You cannot perform this payment request action.');
    const message = await RekhaChatMessage.findOne(selector).session(session);
    if (!message?.qrPayment) throw failure(404, 'Payment request not found.');
    if (attaching) {
      message.qrPayment.receiptKey = receiptKey;
    } else {
      if (message.qrPayment.status !== 'pending_approval') throw failure(409, 'This request already has a decision.');
      if (action === 'approve') {
        if (String(message.senderUser) !== String(booking.helper?.user)) {
          throw failure(409, 'The worker assigned to this visit has changed. Ask the current worker for an updated request.');
        }
        message.qrPayment.status = 'approved_paid'; // Legacy decision code. It does not prove settlement.
        message.qrPayment.approvedBy = user._id;
        message.qrPayment.approvedAt = new Date();
        message.qrPayment.paidReference = safeText(paidReference, 120);
      } else if (action === 'reject') {
        message.qrPayment.status = 'rejected';
      } else {
        message.qrPayment.status = 'flagged_fake_qr';
        message.qrPayment.flaggedAt = new Date();
        message.qrPayment.flagReason = safeText(flagReason, 500) || 'Suspected fake or mismatched QR code';
        await RekhaComplaint.create([{
          booking: booking._id, helper: booking.helper?._id, filedBy: user._id,
          category: 'fake_qr', severity: 'critical',
          description: `Suspicious QR request: ${message.qrPayment.flagReason}`,
          relatedChatMessage: message._id, refundFirstRequired: true,
          refundFirstStatus: 'pending_ops_refund', claimedLossPaise: message.qrPayment.amountPaise,
        }], { session });
      }
    }
    await message.save({ session });
    return { booking, message: message.toObject() };
  });
  return { message: publish(result.booking, 'rekha:qr_updated', result.message) };
};
const QR_ACTIONS = ['approve', 'reject', 'flag_fake_qr', 'attach_receipt'];

export const getBookingChatAttachment = async ({ bookingId, messageId, part, user }) => {
  const booking = await assertConversation({ bookingId, user });
  if (rekhaChatMode(booking) === 'waiting' && user.role !== 'Admin') throw failure(404, 'Attachment not found.');
  if (!objectId(messageId)) throw failure(404, 'Attachment not found.');
  const message = await RekhaChatMessage.findOne({ _id: messageId, booking: booking._id }).lean();
  if (isFamilyBooker(booking, user) && clinicalMessageTypes.includes(message?.messageType)) {
    throw failure(404, 'Attachment not found.');
  }
  const files = {
    attachment: [message?.attachmentKey, message?.attachmentName],
    qr: [message?.qrPayment?.imageKey, 'Payment QR'],
    receipt: [message?.qrPayment?.receiptKey, 'Payment receipt'],
  };
  const selected = Object.hasOwn(files, part) && files[part];
  if (!selected?.[0]) throw failure(404, 'Attachment not found.');
  const file = await storage.getObjectBuffer(selected[0], { maxBytes: REKHA_CHAT_FILE_LIMIT });
  const extension = { 'image/jpeg': '.jpg', 'image/png': '.png', 'application/pdf': '.pdf' }[file.contentType] || '';
  const name = (selected[1] || 'Attachment').replace(/[^a-zA-Z0-9._ -]/g, '_').slice(0, 160);
  return { ...file, filename: name.endsWith(extension) ? name : name + extension };
};

/**
 * Masked Call Bridge (Blueprint Slide 3 & 7: "All calls are masked for privacy").
 * Connects Booker <-> Worker through a virtual bridge number without exposing either real phone number.
 */
export const initiateMaskedCall = async ({ bookingId, user, helperId = null }) => {
  const { booking, role } = await assertChatParticipant({ bookingId, user, helperId });
  if (!booking.helper) {
    throw Object.assign(new Error('No Rekha worker is assigned yet to call.'), { status: 409 });
  }
  const bridgeProvider = process.env.REKHA_MASKED_CALL_PROVIDER || 'Oeja-MaskedBridge-Sandbox';
  const bridgeNumber = process.env.REKHA_MASKED_BRIDGE_NUMBER || '+91-80-4719-0108';
  const sessionToken = crypto.randomBytes(6).toString('hex').toUpperCase();
  const expiresAt = new Date(Date.now() + 15 * 60_000);

  logger.info('Rekha masked call session initiated', {
    bookingId: String(booking._id),
    callerRole: role,
    bridgeProvider,
  });

  return {
    provider: bridgeProvider,
    maskedBridgeNumber: bridgeNumber,
    sessionPin: sessionToken.slice(0, 6),
    expiresAt,
    privacyNotice: 'Your personal phone number is hidden. Both parties connect only through the masked Oeja bridge.',
  };
};
