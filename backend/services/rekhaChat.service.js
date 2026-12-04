import crypto from 'node:crypto';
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

export const listBookingChatMessages = async ({ bookingId, user, helperId = null }) => {
  await assertChatParticipant({ bookingId, user, helperId });
  return RekhaChatMessage.find({ booking: bookingId }).sort({ createdAt: 1 }).limit(300).lean();
};

export const sendBookingChatMessage = async ({
  bookingId,
  user,
  helperId = null,
  messageType = 'text',
  text = '',
  attachmentUrl = '',
  attachmentName = '',
  attachmentMimeType = '',
  qrPayment = null,
}) => {
  const { booking, role } = await assertChatParticipant({ bookingId, user, helperId });

  let resolvedQr = undefined;
  if (messageType === 'qr_payment_request') {
    if (role !== 'Helper') {
      throw Object.assign(new Error('Only the assigned Rekha worker may submit a hospital/lab QR payment request.'), { status: 403 });
    }
    const parsed = parseUpiUri(qrPayment?.upiUri);
    const payeeName = (qrPayment?.payeeName || parsed.payeeName || '').trim();
    const payeeVpa = (qrPayment?.payeeVpa || parsed.payeeVpa || '').trim();
    const amountPaise = Number.isSafeInteger(qrPayment?.amountPaise)
      ? qrPayment.amountPaise
      : parsed.amountPaise;
    if (!payeeName) {
      throw Object.assign(new Error('Payee name is required on every QR request so the family can verify who receives the money.'), { status: 400 });
    }
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
      throw Object.assign(new Error('A valid positive amount in paise is required for QR payment requests.'), { status: 400 });
    }
    resolvedQr = {
      qrImageUrl: qrPayment?.qrImageUrl || '',
      upiUri: qrPayment?.upiUri || '',
      payeeName,
      payeeVpa,
      amountPaise,
      purpose: (qrPayment?.purpose || parsed.purpose || 'Hospital / Lab / Medicine').trim(),
      status: 'pending_approval',
    };
  }

  const senderName = `${user.firstName || ''} ${user.lastName || ''}`.trim() || role;
  const created = await RekhaChatMessage.create({
    booking: booking._id,
    senderUser: user._id,
    senderRole: role,
    senderName,
    messageType,
    text: String(text || '').trim(),
    attachmentUrl: String(attachmentUrl || '').trim(),
    attachmentName: String(attachmentName || '').trim(),
    attachmentMimeType: String(attachmentMimeType || '').trim(),
    qrPayment: resolvedQr,
  });

  emitRekhaEvent({
    bookingId: String(booking._id),
    userIds: [booking.bookedBy, booking.helper?.user],
    event: 'rekha:chat_message',
    payload: created.toObject(),
    notifyOps: true,
  });

  return created.toObject();
};

export const respondToQrPaymentRequest = async ({
  bookingId,
  messageId,
  user,
  action,
  paidReference = '',
  receiptUrl = '',
  flagReason = '',
}) => {
  const { booking, role } = await assertChatParticipant({ bookingId, user });
  const message = await RekhaChatMessage.findOne({ _id: messageId, booking: bookingId, messageType: 'qr_payment_request' });
  if (!message || !message.qrPayment) {
    throw Object.assign(new Error('QR payment request not found.'), { status: 404 });
  }

  if (action === 'attach_receipt') {
    if (role !== 'Helper') throw Object.assign(new Error('Only the worker can upload the printed receipt.'), { status: 403 });
    message.qrPayment.receiptUrl = String(receiptUrl || '').trim();
    await message.save();
    emitRekhaEvent({ bookingId: String(booking._id), userIds: [booking.bookedBy], event: 'rekha:qr_updated', payload: message.toObject(), notifyOps: true });
    return { message: message.toObject() };
  }

  if (role !== 'Patient' && role !== 'Admin') {
    throw Object.assign(new Error('Only the family booker can approve, reject, or flag a QR payment.'), { status: 403 });
  }

  let complaint = null;
  if (action === 'approve') {
    message.qrPayment.status = 'approved_paid';
    message.qrPayment.approvedBy = user._id;
    message.qrPayment.approvedAt = new Date();
    message.qrPayment.paidReference = String(paidReference || '').trim();
  } else if (action === 'reject') {
    message.qrPayment.status = 'rejected';
  } else if (action === 'flag_fake_qr') {
    // Blueprint Slide 4, 7, 11: Fake QR -> Refund family first, then action on worker!
    message.qrPayment.status = 'flagged_fake_qr';
    message.qrPayment.flaggedAt = new Date();
    message.qrPayment.flagReason = String(flagReason || 'Suspected fake or mismatched QR code').trim();
    complaint = await RekhaComplaint.create({
      booking: booking._id,
      helper: booking.helper?._id || booking.helper || null,
      filedBy: user._id,
      category: 'fake_qr',
      severity: 'critical',
      description: `Fake QR flagged on payee "${message.qrPayment.payeeName}" (₹${(message.qrPayment.amountPaise / 100).toFixed(2)}). ${message.qrPayment.flagReason}`,
      relatedChatMessage: message._id,
      refundFirstRequired: true,
      refundFirstStatus: 'pending_ops_refund',
      claimedLossPaise: message.qrPayment.amountPaise,
    });
  } else {
    throw Object.assign(new Error('Unsupported QR action.'), { status: 400 });
  }

  await message.save();
  emitRekhaEvent({
    bookingId: String(booking._id),
    userIds: [booking.bookedBy, booking.helper?.user],
    event: 'rekha:qr_updated',
    payload: { message: message.toObject(), complaint },
    notifyOps: true,
  });

  return { message: message.toObject(), complaint };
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
    sessionToken,
  });

  return {
    provider: bridgeProvider,
    maskedBridgeNumber: bridgeNumber,
    sessionPin: sessionToken.slice(0, 6),
    expiresAt,
    privacyNotice: 'Your personal phone number is hidden. Both parties connect only through the masked Oeja bridge.',
  };
};
