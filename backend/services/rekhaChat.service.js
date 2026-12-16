import crypto from 'node:crypto';
import RekhaBooking from '../models/RekhaBooking.js';
import RekhaChatMessage from '../models/RekhaChatMessage.js';
import RekhaComplaint from '../models/RekhaComplaint.js';
import MedicalRecord from '../models/MedicalRecord.js';
import { computeHelperAge, formatHelperCode } from '../models/Helper.js';
import { getAuthorizedPatientIds } from './patientFamilyAccess.service.js';
import { dispatchRekhaNotification, emitRekhaEvent } from './rekhaNotification.service.js';
import { recordVisitStepDirect } from './visitStep.service.js';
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
    .populate({
      path: 'helper',
      select: 'user helperCode photoUrl gender dateOfBirth locality city verificationStatus trainingCompleted isOejaHero',
      populate: { path: 'user', select: 'firstName lastName gender' },
    })
    .populate({
      path: 'selectedHelper',
      select: 'user helperCode photoUrl gender dateOfBirth locality city verificationStatus trainingCompleted isOejaHero',
      populate: { path: 'user', select: 'firstName lastName gender' },
    })
    .lean();
  if (!booking) throw Object.assign(new Error('Booking not found.'), { status: 404 });

  if (user.role === 'Admin') return { booking, role: 'Admin' };

  if (user.role === 'Helper') {
    const assignedHelperId = booking.helper?._id?.toString() || booking.helper?.toString();
    const assignedUserId = booking.helper?.user?._id?.toString() || booking.helper?.user?.toString();
    if (assignedUserId === user._id.toString() || (helperId && assignedHelperId === helperId.toString())) {
      return { booking, role: 'Helper' };
    }
    throw Object.assign(new Error('You are not assigned to this Rekha booking.'), { status: 403 });
  }

  if (user.role === 'Patient') {
    const canTrackIds = await getAuthorizedPatientIds({ userId: user._id, permission: 'canTrack' });
    if (
      booking.bookedBy?.toString() === user._id.toString()
      || canTrackIds.some((id) => id.toString() === booking.patient.toString())
    ) {
      return { booking, role: 'Patient' };
    }
    throw Object.assign(new Error('Not authorized to access this booking chat.'), { status: 403 });
  }

  throw Object.assign(new Error('Not authorized to access this booking chat.'), { status: 403 });
};

export const buildHelperIdentitySnapshot = (helperDoc) => {
  if (!helperDoc || typeof helperDoc !== 'object' || !helperDoc._id) return null;
  const userObj = helperDoc.user && typeof helperDoc.user === 'object' ? helperDoc.user : null;
  return {
    helperId: helperDoc._id,
    helperCode: formatHelperCode(helperDoc),
    name: `${userObj?.firstName || ''} ${userObj?.lastName || ''}`.trim() || 'Rekha Helper',
    photoUrl: helperDoc.photoUrl || '',
    gender: helperDoc.gender || userObj?.gender || '',
    age: computeHelperAge(helperDoc.dateOfBirth),
    locality: helperDoc.locality || '',
    city: helperDoc.city || '',
    kycVerified: helperDoc.verificationStatus === 'Approved',
    policeVerified: helperDoc.verificationStatus === 'Approved',
    trainingCompleted: Boolean(helperDoc.trainingCompleted),
    isOejaHero: Boolean(helperDoc.isOejaHero),
  };
};

export const listBookingChatMessages = async ({ bookingId, user, helperId = null }) => {
  const { booking } = await assertChatParticipant({ bookingId, user, helperId });
  const messages = await RekhaChatMessage.find({ booking: bookingId }).sort({ createdAt: 1 }).limit(500).lean();
  return {
    messages,
    chatSession: booking.chatSession || { status: 'open' },
    chatAuditConsent: booking.chatAuditConsent || { consented: true },
    assignedHelper: buildHelperIdentitySnapshot(booking.helper || booking.selectedHelper),
    jobClosure: booking.jobClosure || null,
    visitStatus: booking.visitStatus || 'unassigned',
  };
};

export const postHelperIdentityCard = async ({ booking, helperDoc, actorUserId, text = '' }) => {
  const identity = buildHelperIdentitySnapshot(helperDoc);
  if (!identity) return null;
  const created = await RekhaChatMessage.create({
    booking: booking._id,
    senderUser: actorUserId || booking.bookedBy,
    senderRole: 'System',
    senderName: 'Oeja Rekha Verified ID',
    messageType: 'helper_identity',
    text: text || `${identity.name} (${identity.helperCode}) — KYC & Police Verified Oeja Rekha Helper.`,
    helperIdentity: identity,
    auditMeta: { recordedAt: new Date() },
  });
  const obj = created.toObject();
  const helperUserId = helperDoc.user?._id || helperDoc.user || booking.helper?.user?._id || booking.helper?.user;
  emitRekhaEvent({
    bookingId: String(booking._id),
    userIds: [booking.bookedBy, helperUserId].filter(Boolean),
    event: 'rekha:chat_message',
    payload: obj,
    notifyOps: true,
  });
  return obj;
};

export const postSystemChatMessage = async ({ booking, actorUserId, text }) => {
  const created = await RekhaChatMessage.create({
    booking: booking._id,
    senderUser: actorUserId || booking.bookedBy,
    senderRole: 'System',
    senderName: 'Oeja Rekha',
    messageType: 'system',
    text: String(text || '').trim(),
    auditMeta: { recordedAt: new Date() },
  });
  const obj = created.toObject();
  emitRekhaEvent({
    bookingId: String(booking._id),
    userIds: [booking.bookedBy, booking.helper?.user || booking.helper],
    event: 'rekha:chat_message',
    payload: obj,
    notifyOps: true,
  });
  return obj;
};

export const sendBookingChatMessage = async ({
  bookingId,
  user,
  helperId = null,
  messageType = 'text',
  text = '',
  locationPin = null,
  attachmentUrl = '',
  attachmentFileKey = '',
  attachmentName = '',
  attachmentMimeType = '',
  attachmentSize = 0,
  qrPayment = null,
  req = null,
}) => {
  const { booking, role } = await assertChatParticipant({ bookingId, user, helperId });

  if (booking.chatSession?.status === 'closed' && role !== 'Admin') {
    throw Object.assign(
      new Error('This chat session has been closed by both Helper and Booker. It is now read-only for audit.'),
      { status: 409, code: 'CHAT_SESSION_CLOSED' },
    );
  }

  let resolvedLocation = undefined;
  if (messageType === 'location') {
    const lat = Number(locationPin?.lat);
    const lng = Number(locationPin?.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      throw Object.assign(new Error('Valid latitude and longitude coordinates are required to pin a location.'), { status: 400 });
    }
    const label = String(locationPin?.label || 'Pinned Location').trim().slice(0, 160);
    const addressText = String(locationPin?.addressText || text || '').trim().slice(0, 500);
    const mapUrl = `https://www.google.com/maps?q=${lat},${lng}`;
    resolvedLocation = { lat, lng, label, addressText, mapUrl };
  }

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

  if (
    messageType === 'text'
    && !String(text || '').trim()
    && !attachmentUrl
    && !attachmentFileKey
  ) {
    throw Object.assign(new Error('Message text or attachment is required.'), { status: 400 });
  }

  const senderName = `${user.firstName || ''} ${user.lastName || ''}`.trim() || role;
  const created = await RekhaChatMessage.create({
    booking: booking._id,
    senderUser: user._id,
    senderRole: role,
    senderName,
    messageType,
    text: String(text || '').trim(),
    locationPin: resolvedLocation,
    attachmentUrl: String(attachmentUrl || '').trim(),
    attachmentFileKey: String(attachmentFileKey || '').trim(),
    attachmentName: String(attachmentName || '').trim(),
    attachmentMimeType: String(attachmentMimeType || '').trim(),
    attachmentSize: Number(attachmentSize) || 0,
    qrPayment: resolvedQr,
    auditMeta: {
      ip: String(req?.ip || '').slice(0, 80),
      userAgent: String(req?.get?.('user-agent') || '').slice(0, 300),
      recordedAt: new Date(),
    },
  });

  // Also keep booking's latest known GPS synced when a location pin is dropped in chat
  if (resolvedLocation) {
    await RekhaBooking.updateOne(
      { _id: booking._id },
      {
        $set: {
          'tripTimer.lastKnownGps': {
            lat: resolvedLocation.lat,
            lng: resolvedLocation.lng,
            updatedAt: new Date(),
          },
        },
      },
    ).catch(() => {});
  }

  const payload = created.toObject();
  const helperUserId = booking.helper?.user?._id || booking.helper?.user || null;
  emitRekhaEvent({
    bookingId: String(booking._id),
    userIds: [booking.bookedBy, helperUserId].filter(Boolean),
    event: 'rekha:chat_message',
    payload,
    notifyOps: true,
  });

  // Persist & push real-time notification to the other participant so no message is missed
  const recipientUserId = role === 'Helper' ? booking.bookedBy : helperUserId;
  if (recipientUserId && String(recipientUserId) !== String(user._id)) {
    const previewLabel = messageType === 'location'
      ? `shared a location pin (${resolvedLocation?.label || 'Map Pin'})`
      : messageType === 'qr_payment_request'
        ? `sent a QR payment request (₹${((resolvedQr?.amountPaise || 0) / 100).toFixed(2)})`
        : ['document', 'slip', 'report', 'receipt'].includes(messageType)
          ? `shared a file (${attachmentName || messageType})`
          : String(text || '').slice(0, 120);
    await dispatchRekhaNotification({
      recipients: [recipientUserId],
      type: 'RekhaChat',
      title: `New Rekha Chat Message from ${senderName}`,
      message: `${senderName}: ${previewLabel}`,
      bookingId: booking._id,
      actionUrl: role === 'Helper' ? `/patient/rekha/bookings/${booking._id}` : '/helper/dashboard',
      priority: messageType === 'qr_payment_request' ? 'high' : 'normal',
      meta: { bookingId: String(booking._id), messageId: String(created._id), messageType },
    }).catch(() => {});
  }

  return payload;
};

/**
 * Dual-Close Chat Session (Rekha V2):
 * Chat stays open until BOTH the Helper AND the Booker confirm closure.
 * Once both confirm, chat becomes read-only and remains stored permanently for audit.
 */
export const closeBookingChatSession = async ({ bookingId, user, helperId = null }) => {
  const { booking, role } = await assertChatParticipant({ bookingId, user, helperId });
  if (role !== 'Patient' && role !== 'Helper' && role !== 'Admin') {
    throw Object.assign(new Error('Only the Booker or assigned Helper can close this chat.'), { status: 403 });
  }

  const liveBooking = await RekhaBooking.findById(booking._id).populate({ path: 'helper', select: 'user' });
  if (!liveBooking) throw Object.assign(new Error('Booking not found.'), { status: 404 });

  if (liveBooking.chatSession?.status === 'closed') {
    return { chatSession: liveBooking.chatSession, fullyClosed: true };
  }

  const now = new Date();
  if (!liveBooking.chatSession) liveBooking.chatSession = { status: 'open', openedAt: liveBooking.createdAt };

  if (role === 'Helper') {
    liveBooking.chatSession.helperClosedAt = liveBooking.chatSession.helperClosedAt || now;
    liveBooking.chatSession.helperClosedBy = user._id;
  } else if (role === 'Patient') {
    liveBooking.chatSession.bookerClosedAt = liveBooking.chatSession.bookerClosedAt || now;
    liveBooking.chatSession.bookerClosedBy = user._id;
  } else if (role === 'Admin') {
    liveBooking.chatSession.helperClosedAt = liveBooking.chatSession.helperClosedAt || now;
    liveBooking.chatSession.bookerClosedAt = liveBooking.chatSession.bookerClosedAt || now;
  }

  const hasHelper = Boolean(liveBooking.helper);
  const bothClosed = Boolean(liveBooking.chatSession.bookerClosedAt) && (!hasHelper || Boolean(liveBooking.chatSession.helperClosedAt));

  if (bothClosed) {
    liveBooking.chatSession.status = 'closed';
    liveBooking.chatSession.closedAt = now;
    if (liveBooking.visitStatus === 'service_ended' || liveBooking.visitStatus === 'completed') {
      liveBooking.visitStatus = 'closed';
    }
  }

  await liveBooking.save();

  const senderLabel = role === 'Helper' ? 'Rekha Helper' : role === 'Patient' ? 'Booker' : 'Admin Ops';
  const sysText = bothClosed
    ? 'Chat closed by both Helper and Booker. All messages, map pins, and documents remain safely archived for audit.'
    : `${senderLabel} confirmed to close this chat. Waiting for the other party to confirm closure.`;

  await postSystemChatMessage({
    booking: liveBooking,
    actorUserId: user._id,
    text: sysText,
  });

  if (bothClosed) {
    await recordVisitStepDirect({
      bookingId: liveBooking._id,
      step: 'closed',
      actorUserId: user._id,
      actorRole: role,
      note: 'Chat session closed by both Helper and Booker.',
    }).catch(() => {});
  }

  const helperUserId = liveBooking.helper?.user?._id || liveBooking.helper?.user || null;
  emitRekhaEvent({
    bookingId: String(liveBooking._id),
    userIds: [liveBooking.bookedBy, helperUserId].filter(Boolean),
    event: 'rekha:chat_session_updated',
    payload: {
      bookingId: String(liveBooking._id),
      chatSession: liveBooking.chatSession,
      visitStatus: liveBooking.visitStatus,
      fullyClosed: bothClosed,
    },
    notifyOps: true,
  });

  const notifyRecipients = bothClosed
    ? [liveBooking.bookedBy, helperUserId].filter(Boolean)
    : [role === 'Helper' ? liveBooking.bookedBy : helperUserId].filter(Boolean);
  await dispatchRekhaNotification({
    recipients: notifyRecipients,
    type: 'RekhaBooking',
    title: bothClosed ? 'Rekha Chat Closed & Archived' : `${senderLabel} Requested Chat Closure`,
    message: sysText,
    bookingId: liveBooking._id,
    actionUrl: `/patient/rekha/bookings/${liveBooking._id}`,
    priority: 'normal',
  }).catch(() => {});

  return {
    chatSession: liveBooking.chatSession,
    visitStatus: liveBooking.visitStatus,
    fullyClosed: bothClosed,
  };
};

/**
 * 1-Tap Save Chat Attachment to Patient's Oeja Vault.
 */
export const saveChatAttachmentToVault = async ({ bookingId, messageId, user, recordType = 'Report' }) => {
  const { booking, role } = await assertChatParticipant({ bookingId, user });
  if (role !== 'Patient' && role !== 'Admin') {
    throw Object.assign(new Error('Only the patient or family booker can save chat files to Oeja Vault.'), { status: 403 });
  }

  const msg = await RekhaChatMessage.findOne({ _id: messageId, booking: booking._id });
  if (!msg) throw Object.assign(new Error('Chat message not found.'), { status: 404 });
  if (!msg.attachmentFileKey && !msg.attachmentUrl) {
    throw Object.assign(new Error('This chat message does not contain a file to save.'), { status: 400 });
  }

  if (msg.savedToVault && msg.savedMedicalRecordId) {
    return { alreadySaved: true, recordId: msg.savedMedicalRecordId, message: msg.toObject() };
  }

  const allowedTypes = ['Report', 'Prescription', 'Lab', 'Discharge', 'Bill', 'Photo'];
  const inferredType = msg.messageType === 'receipt'
    ? 'Bill'
    : msg.messageType === 'slip'
      ? 'Prescription'
      : allowedTypes.includes(recordType)
        ? recordType
        : 'Report';

  const record = await MedicalRecord.create({
    patient: booking.patient,
    type: inferredType,
    source: 'rekha',
    recordType: inferredType === 'Prescription' ? 'Prescription' : inferredType === 'Lab' ? 'Lab Result' : 'Uploaded Document',
    title: msg.attachmentName || `Rekha ${inferredType} (${booking.hospitalName || booking.date})`,
    notes: msg.text || `Saved from Oeja Rekha booking chat (${booking.hospitalName || booking.department})`,
    fileKey: msg.attachmentFileKey || '',
    fileUrl: msg.attachmentUrl || '',
    mimeType: msg.attachmentMimeType || 'application/octet-stream',
    fileSize: msg.attachmentSize || 0,
    uploadedBy: user._id,
    extractedValues: {
      rekhaBookingId: String(booking._id),
      rekhaChatMessageId: String(msg._id),
      savedFromChatAt: new Date().toISOString(),
    },
  });

  msg.savedToVault = true;
  msg.savedToAbha = true;
  msg.savedMedicalRecordId = record._id;
  await msg.save();

  emitRekhaEvent({
    bookingId: String(booking._id),
    userIds: [booking.bookedBy],
    event: 'rekha:chat_message_updated',
    payload: msg.toObject(),
    notifyOps: false,
  });

  return { alreadySaved: false, recordId: record._id, record, message: msg.toObject() };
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
