import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import RekhaBooking from '../models/RekhaBooking.js';
import Helper from '../models/Helper.js';
import VisitStep from '../models/VisitStep.js';
import MedicalRecord from '../models/MedicalRecord.js';
import RekhaChatMessage from '../models/RekhaChatMessage.js';
import RekhaRating from '../models/RekhaRating.js';
import RekhaComplaint from '../models/RekhaComplaint.js';
import RekhaEmergencyIncident from '../models/RekhaEmergencyIncident.js';
import RekhaInsuranceClaim from '../models/RekhaInsuranceClaim.js';
import RekhaWorkerPayout from '../models/RekhaWorkerPayout.js';
import storage from '../adapters/storage/index.js';
import { VAULT_ALLOWED_MIME_TYPES, VAULT_SIGNED_URL_TTL_SECONDS } from '../constants/vault.js';
import {
  assertChatParticipant,
  closeBookingChatSession,
  initiateMaskedCall,
  listBookingChatMessages,
  postHelperIdentityCard,
  postSystemChatMessage,
  respondToQrPaymentRequest,
  saveChatAttachmentToVault,
  sendBookingChatMessage,
} from '../services/rekhaChat.service.js';
import {
  getDecryptedCallRecording,
  saveEncryptedCallRecording,
} from '../services/rekhaCallRecording.service.js';
import {
  confirmBookingJobClosure,
  disputeBookingJobClosure,
} from '../services/rekhaClosureAutoConfirm.service.js';
import {
  dispatchRekhaNotification,
  emitRekhaEvent,
  notifyMatchingRekhaHelpers,
} from '../services/rekhaNotification.service.js';
import {
  completeShiftHandover,
  getBookingShifts,
  selectReplacementWorker,
  startBedsideHandoverOverlap,
} from '../services/rekhaShift.service.js';
import {
  triggerRekhaEmergency,
  updateRekhaEmergencyIncident,
} from '../services/rekhaEmergency.service.js';
import { getCurrentPricingConfig, getEffectiveHourlyConfig } from '../services/rekhaPricing.service.js';
import { recordVisitStepDirect } from '../services/visitStep.service.js';
import { ingestBufferToVault } from '../services/vaultIngest.service.js';
import logger from '../utils/logger.js';

const sendErr = (res, error, fallback = 'Operation failed.') => {
  const status = error.status || (error.code === 'PATIENT_NEVER_LEFT_ALONE' || error.code === 'OVERLAP_IN_PROGRESS' ? 409 : 500);
  if (status >= 500) logger.error(fallback, { error });
  return res.status(status).json({
    message: status >= 500 ? fallback : error.message,
    ...(error.code ? { code: error.code } : {}),
    ...(error.remainingSeconds ? { remainingSeconds: error.remainingSeconds } : {}),
  });
};

// ── Live Timeline, Receipts & Final Bill ────────────────────────────────────
export const getBookingTimeline = async (req, res) => {
  try {
    const { booking } = await assertChatParticipant({ bookingId: req.params.bookingId, user: req.user, helperId: req.helper?._id });
    const [steps, shifts, emergencies, ratings] = await Promise.all([
      VisitStep.find({ booking: booking._id }).sort({ occurredAt: 1 }).lean(),
      getBookingShifts(booking._id),
      RekhaEmergencyIncident.find({ booking: booking._id }).sort({ createdAt: -1 }).lean(),
      RekhaRating.find({ booking: booking._id }).lean(),
    ]);
    return res.json({
      bookingId: booking._id,
      visitStatus: booking.visitStatus,
      travelLog: booking.travelLog || null,
      tripTimer: booking.tripTimer || null,
      insurance: booking.insurance || null,
      finalBill: booking.finalBill || null,
      abhaSync: booking.abhaSync || null,
      hasActiveEmergency: Boolean(booking.hasActiveEmergency),
      steps,
      shifts,
      emergencies,
      ratings,
    });
  } catch (error) { return sendErr(res, error, 'Unable to load booking timeline.'); }
};

export const settleFinalBillBalance = async (req, res) => {
  try {
    const booking = await RekhaBooking.findOne({ _id: req.params.bookingId, bookedBy: req.user._id });
    if (!booking) return res.status(404).json({ message: 'Booking not found.' });
    if (!booking.finalBill?.computedAt) {
      return res.status(409).json({ message: 'Final bill is generated only after Service ended.' });
    }
    if (booking.finalBill.balancePaymentStatus === 'paid' || booking.finalBill.balanceDuePaise === 0) {
      return res.json({ booking, alreadySettled: true });
    }
    booking.finalBill.balancePaymentStatus = 'paid';
    booking.finalBill.balancePaidAt = new Date();
    booking.visitStatus = 'closed';
    await booking.save();
    await recordVisitStepDirect({
      bookingId: booking._id,
      step: 'closed',
      actorUserId: req.user._id,
      actorRole: 'Patient',
      note: `Balance ₹${(booking.finalBill.balanceDuePaise / 100).toFixed(2)} settled in-app.`,
    });
    await dispatchRekhaNotification({
      recipients: [booking.bookedBy],
      type: 'RekhaBooking',
      title: 'Final Rekha Balance Settled',
      message: `Balance payment of ₹${(booking.finalBill.balanceDuePaise / 100).toFixed(2)} for ${booking.hospitalName || 'Hospital Visit'} is complete.`,
      bookingId: booking._id,
      actionUrl: `/patient/rekha/bookings/${booking._id}`,
    }).catch(() => {});
    return res.json({ booking, settled: true });
  } catch (error) { return sendErr(res, error, 'Unable to settle final balance.'); }
};

// ── One-Tap ABHA & Oeja Vault Sync (Blueprint Slide 1, 4, 9, 10) ────────────
export const syncBookingReportsToAbha = async (req, res) => {
  try {
    if (req.body?.consentGiven !== true) {
      return res.status(400).json({ message: 'Explicit user consent is required before saving reports to ABHA and Oeja Vault.' });
    }
    const { booking } = await assertChatParticipant({ bookingId: req.params.bookingId, user: req.user });
    const queueOejaScan = Boolean(req.body?.queueOejaScan);

    const reportMessages = await RekhaChatMessage.find({
      booking: booking._id,
      messageType: { $in: ['report', 'slip', 'receipt'] },
      savedToAbha: { $ne: true },
    }).lean();

    const createdRecordIds = [];
    for (const msg of reportMessages) {
      const vaultType = msg.messageType === 'receipt' ? 'Bill' : msg.messageType === 'slip' ? 'Prescription' : 'Report';
      const record = await MedicalRecord.create({
        patient: booking.patient,
        fileUrl: msg.attachmentUrl || '',
        recordType: msg.messageType === 'report' ? 'Lab Result' : 'Uploaded Document',
        notes: msg.text || `Oeja Rekha ${vaultType} from booking ${booking._id}`,
        type: vaultType,
        source: 'rekha',
        extractedValues: {
          rekhaBookingId: String(booking._id),
          abhaConsentGiven: true,
          abhaSyncedAt: new Date().toISOString(),
          oejaScanQueued: queueOejaScan,
          originalAttachmentName: msg.attachmentName || '',
        },
      });
      createdRecordIds.push(record._id);
      await RekhaChatMessage.updateOne({ _id: msg._id }, { $set: { savedToAbha: true, savedMedicalRecordId: record._id } });
    }

    // Even if there are no separate attachment messages yet, persist a visit summary record into Vault/ABHA
    if (createdRecordIds.length === 0) {
      const summary = await MedicalRecord.create({
        patient: booking.patient,
        recordType: 'Visit Note',
        notes: `Oeja Rekha hospital visit summary (${booking.date}, ${booking.department}).`,
        type: 'Report',
        source: 'rekha',
        extractedValues: {
          rekhaBookingId: String(booking._id),
          abhaConsentGiven: true,
          abhaSyncedAt: new Date().toISOString(),
          oejaScanQueued: queueOejaScan,
        },
      });
      createdRecordIds.push(summary._id);
    }

    const now = new Date();
    const updated = await RekhaBooking.findByIdAndUpdate(
      booking._id,
      {
        $set: {
          'abhaSync.synced': true,
          'abhaSync.consentGiven': true,
          'abhaSync.consentAt': now,
          'abhaSync.syncedAt': now,
          'abhaSync.oejaScanQueued': queueOejaScan,
        },
        $addToSet: { 'abhaSync.recordIds': { $each: createdRecordIds } },
      },
      { new: true },
    ).lean();

    return res.json({
      synced: true,
      recordsSavedCount: createdRecordIds.length,
      recordIds: createdRecordIds,
      abhaSync: updated.abhaSync,
    });
  } catch (error) { return sendErr(res, error, 'Unable to sync reports to ABHA.'); }
};

// ── In-App Chat, Map Pins, Documents, Vault Save, Dual Close & Masked Call ──
export const getBookingChat = async (req, res) => {
  try {
    const result = await listBookingChatMessages({ bookingId: req.params.bookingId, user: req.user, helperId: req.helper?._id });
    return res.json(result);
  } catch (error) { return sendErr(res, error, 'Unable to load booking chat.'); }
};

export const postBookingChat = async (req, res) => {
  try {
    const message = await sendBookingChatMessage({
      bookingId: req.params.bookingId,
      user: req.user,
      helperId: req.helper?._id,
      messageType: req.body?.messageType || 'text',
      text: req.body?.text,
      locationPin: req.body?.locationPin || null,
      attachmentUrl: req.body?.attachmentUrl,
      attachmentFileKey: req.body?.attachmentFileKey,
      attachmentName: req.body?.attachmentName,
      attachmentMimeType: req.body?.attachmentMimeType,
      qrPayment: req.body?.qrPayment,
      req,
    });
    return res.status(201).json({ message });
  } catch (error) { return sendErr(res, error, 'Unable to send chat message.'); }
};

export const uploadBookingChatFile = async (req, res) => {
  try {
    const { booking } = await assertChatParticipant({
      bookingId: req.params.bookingId,
      user: req.user,
      helperId: req.helper?._id,
    });
    if (booking.chatSession?.status === 'closed' && req.user.role !== 'Admin') {
      return res.status(409).json({ message: 'This chat session is closed and read-only for audit.' });
    }
    if (!req.file?.buffer) {
      return res.status(400).json({ message: 'Please attach a PDF, JPEG, or PNG file.' });
    }
    const ext = VAULT_ALLOWED_MIME_TYPES[req.file.mimetype];
    if (!ext) {
      return res.status(400).json({ message: 'Only PDF, JPEG, and PNG files are allowed in Rekha chat.' });
    }
    const fileKey = `patients/${booking.patient}/rekha/${booking._id}/${randomUUID()}.${ext}`;
    await storage.putObject(fileKey, req.file.buffer, req.file.mimetype);

    const allowedMsgTypes = ['document', 'slip', 'report', 'receipt'];
    const msgType = allowedMsgTypes.includes(req.body?.messageType) ? req.body.messageType : 'document';
    const message = await sendBookingChatMessage({
      bookingId: booking._id,
      user: req.user,
      helperId: req.helper?._id,
      messageType: msgType,
      text: req.body?.caption || req.body?.text || '',
      attachmentFileKey: fileKey,
      attachmentName: String(req.file.originalname || `rekha-file.${ext}`).slice(0, 200),
      attachmentMimeType: req.file.mimetype,
      attachmentSize: req.file.buffer.length,
      req,
    });

    const downloadUrl = await storage.getUrl(fileKey, VAULT_SIGNED_URL_TTL_SECONDS, {
      inline: true,
      filename: message.attachmentName,
      contentType: req.file.mimetype,
    });

    return res.status(201).json({ message, downloadUrl, expiresIn: VAULT_SIGNED_URL_TTL_SECONDS });
  } catch (error) { return sendErr(res, error, 'Unable to upload file to booking chat.'); }
};

export const getBookingChatFileUrl = async (req, res) => {
  try {
    const { booking } = await assertChatParticipant({
      bookingId: req.params.bookingId,
      user: req.user,
      helperId: req.helper?._id,
    });
    const msg = await RekhaChatMessage.findOne({ _id: req.params.messageId, booking: booking._id }).lean();
    if (!msg) return res.status(404).json({ message: 'Chat message not found.' });
    if (msg.attachmentFileKey) {
      const url = await storage.getUrl(msg.attachmentFileKey, VAULT_SIGNED_URL_TTL_SECONDS, {
        inline: req.query.inline !== 'false',
        filename: msg.attachmentName || 'rekha-attachment',
        contentType: msg.attachmentMimeType || undefined,
      });
      return res.json({ url, expiresIn: VAULT_SIGNED_URL_TTL_SECONDS });
    }
    if (msg.attachmentUrl) return res.json({ url: msg.attachmentUrl, expiresIn: null });
    return res.status(404).json({ message: 'No attachment found on this message.' });
  } catch (error) { return sendErr(res, error, 'Unable to access chat attachment.'); }
};

export const saveBookingChatFileToVault = async (req, res) => {
  try {
    const result = await saveChatAttachmentToVault({
      bookingId: req.params.bookingId,
      messageId: req.params.messageId,
      user: req.user,
      recordType: req.body?.recordType || 'Report',
    });
    return res.status(result.alreadySaved ? 200 : 201).json(result);
  } catch (error) { return sendErr(res, error, 'Unable to save chat document to Oeja Vault.'); }
};

export const closeBookingChat = async (req, res) => {
  try {
    const result = await closeBookingChatSession({
      bookingId: req.params.bookingId,
      user: req.user,
      helperId: req.helper?._id,
    });
    return res.json(result);
  } catch (error) { return sendErr(res, error, 'Unable to close chat session.'); }
};

/**
 * Local Dev / Non-Production Upfront Deposit Confirmation Helper:
 * Allows testing the complete simple Rekha chat flow locally when live Razorpay keys
 * are not configured. Strictly blocked when NODE_ENV === 'production'.
 */
export const confirmDevRekhaBookingPayment = async (req, res) => {
  if (process.env.NODE_ENV === 'production') {
    return res.status(403).json({ message: 'Simulated payment confirmation is disabled in production.' });
  }
  try {
    const booking = await RekhaBooking.findOne({ _id: req.params.bookingId, bookedBy: req.user._id });
    if (!booking) return res.status(404).json({ message: 'Booking not found.' });
    if (booking.status === 'confirmed') return res.json({ booking, alreadyConfirmed: true });
    if (booking.status !== 'pending_payment') {
      return res.status(409).json({ message: `Cannot confirm payment for booking in status "${booking.status}".` });
    }
    const now = new Date();
    booking.status = 'confirmed';
    booking.assignmentState = 'pending';
    booking.chatSession = { status: 'open', openedAt: booking.chatSession?.openedAt || now };
    await booking.save();

    await postSystemChatMessage({
      booking,
      actorUserId: req.user._id,
      text: booking.selectedHelper
        ? `Upfront booking deposit confirmed (₹${((booking.priceSnapshot?.totalAmountPaise || 0) / 100).toFixed(2)}). Your request has been sent directly to your chosen verified Rekha Helper. You can already share your exact address or map pin below.`
        : `Upfront booking deposit confirmed (₹${((booking.priceSnapshot?.totalAmountPaise || 0) / 100).toFixed(2)}). Your booking is now live — sent to matching verified Rekha Helpers. You can already share your exact address or map pin below.`,
    }).catch(() => {});

    if (booking.selectedHelper) {
      const chosenHelper = await Helper.findById(booking.selectedHelper)
        .select('user helperCode photoUrl gender dateOfBirth locality city verificationStatus trainingCompleted isOejaHero')
        .populate('user', 'firstName lastName gender')
        .lean()
        .catch(() => null);
      if (chosenHelper) {
        await postHelperIdentityCard({
          booking,
          helperDoc: chosenHelper,
          actorUserId: req.user._id,
          text: `Selected Rekha Helper: ${`${chosenHelper.user?.firstName || ''} ${chosenHelper.user?.lastName || ''}`.trim() || 'Rekha Helper'} (${chosenHelper.helperCode || `OEJA-RKH-${String(chosenHelper._id).slice(-5).toUpperCase()}`}). Awaiting their acceptance.`,
        }).catch(() => {});
      }
    }

    const matchResult = await notifyMatchingRekhaHelpers({
      booking,
      payload: {
        bookingId: String(booking._id),
        hospitalName: booking.hospitalName || 'Hospital Visit',
        locality: booking.pickupAddress?.locality || '',
        date: booking.date,
        slotStart: booking.slotStart,
        expectedHours: booking.expectedHours,
        selectedHelperId: booking.selectedHelper ? String(booking.selectedHelper) : null,
      },
    });

    await dispatchRekhaNotification({
      recipients: [booking.bookedBy],
      type: 'RekhaBooking',
      title: 'Oeja Rekha Booking Confirmed',
      message: matchResult.matchedCount > 0
        ? `Upfront deposit confirmed for ${booking.hospitalName || 'Hospital Visit'}. Request sent to ${matchResult.matchedCount} matching verified helper${matchResult.matchedCount === 1 ? '' : 's'}.`
        : `Upfront deposit confirmed for ${booking.hospitalName || 'Hospital Visit'}. Waiting for an available verified helper to accept.`,
      bookingId: booking._id,
      actionUrl: `/patient/rekha/bookings/${booking._id}`,
      priority: 'normal',
      smsPhone: booking.patientSnapshot?.smsUpdatesPhone,
      smsStep: 'locked',
    }).catch(() => {});

    emitRekhaEvent({
      bookingId: String(booking._id),
      userIds: [booking.bookedBy],
      event: 'rekha:status_update',
      payload: { bookingId: String(booking._id), status: 'confirmed', visitStatus: 'unassigned' },
      notifyOps: true,
    });

    return res.json({ booking, confirmed: true, mode: 'dev_upfront_confirmed', matchedHelpersNotified: matchResult.matchedCount });
  } catch (error) { return sendErr(res, error, 'Unable to confirm upfront booking deposit.'); }
};

export const getAdminBookingAuditChat = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.bookingId)) {
      return res.status(400).json({ message: 'Invalid bookingId.' });
    }
    const booking = await RekhaBooking.findById(req.params.bookingId)
      .populate('hospital', 'name address')
      .populate({ path: 'patient', select: 'user', populate: { path: 'user', select: 'firstName lastName phone' } })
      .populate({ path: 'bookedBy', select: 'firstName lastName email phone' })
      .populate({ path: 'helper', select: 'user locality city', populate: { path: 'user', select: 'firstName lastName phone' } })
      .lean();
    if (!booking) return res.status(404).json({ message: 'Booking not found.' });

    const messages = await RekhaChatMessage.find({ booking: booking._id }).sort({ createdAt: 1 }).lean();
    const locationPins = messages.filter((m) => m.messageType === 'location' && m.locationPin);
    const documents = messages.filter((m) => m.attachmentFileKey || m.attachmentUrl);
    const callRecordings = messages.filter((m) => m.messageType === 'call_recording');

    return res.json({
      booking,
      auditSummary: {
        chatAuditConsent: booking.chatAuditConsent || null,
        chatSession: booking.chatSession || null,
        jobClosure: booking.jobClosure || null,
        totalMessages: messages.length,
        pinnedLocationsCount: locationPins.length,
        sharedDocumentsCount: documents.length,
        callRecordingsCount: callRecordings.length,
      },
      messages,
      locationPins,
    });
  } catch (error) { return sendErr(res, error, 'Unable to load booking audit chat.'); }
};

export const handleQrPaymentAction = async (req, res) => {
  try {
    const result = await respondToQrPaymentRequest({
      bookingId: req.params.bookingId,
      messageId: req.params.messageId,
      user: req.user,
      action: req.body?.action,
      paidReference: req.body?.paidReference,
      receiptUrl: req.body?.receiptUrl,
      flagReason: req.body?.flagReason,
    });
    return res.json(result);
  } catch (error) { return sendErr(res, error, 'Unable to update QR payment request.'); }
};

export const requestMaskedCall = async (req, res) => {
  try {
    const session = await initiateMaskedCall({ bookingId: req.params.bookingId, user: req.user, helperId: req.helper?._id });
    return res.json({ maskedCall: session });
  } catch (error) { return sendErr(res, error, 'Unable to initiate masked call.'); }
};

// ── In-Chat Encrypted Internet Voice Call Recordings (Audit + Replay) ───────
export const uploadBookingCallRecording = async (req, res) => {
  try {
    const message = await saveEncryptedCallRecording({
      bookingId: req.params.bookingId,
      user: req.user,
      helperId: req.helper?._id,
      callId: req.body?.callId,
      status: req.body?.status || 'completed',
      startedAt: req.body?.startedAt,
      endedAt: req.body?.endedAt,
      durationSeconds: req.body?.durationSeconds,
      audioBuffer: req.file?.buffer || null,
      mimeType: req.file?.mimetype || req.body?.mimeType || 'audio/webm',
      callerConsentedAt: req.body?.callerConsentedAt,
      calleeConsentedAt: req.body?.calleeConsentedAt,
      req,
    });
    return res.status(201).json({ message });
  } catch (error) { return sendErr(res, error, 'Unable to save encrypted call recording.'); }
};

export const streamBookingCallRecording = async (req, res) => {
  try {
    const { buffer, mimeType, filename, sha256 } = await getDecryptedCallRecording({
      bookingId: req.params.bookingId,
      messageId: req.params.messageId,
      user: req.user,
      helperId: req.helper?._id,
      req,
    });
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.setHeader('Content-Length', String(buffer.length));
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (sha256) res.setHeader('X-Audit-SHA256', sha256);
    return res.send(buffer);
  } catch (error) { return sendErr(res, error, 'Unable to stream encrypted call recording.'); }
};

// ── Two-Step Task Closure Confirmation & Dispute (Booker / Admin) ───────────
export const confirmRekhaJobClosure = async (req, res) => {
  try {
    const result = await confirmBookingJobClosure({
      bookingId: req.params.bookingId,
      actorUserId: req.user._id,
      actorRole: req.user.role,
      confirmationMode: req.user.role === 'Admin' ? 'admin_resolved' : 'booker_confirmed',
    });
    return res.json(result);
  } catch (error) { return sendErr(res, error, 'Unable to confirm task closure.'); }
};

export const disputeRekhaJobClosure = async (req, res) => {
  try {
    const result = await disputeBookingJobClosure({
      bookingId: req.params.bookingId,
      actorUserId: req.user._id,
      reason: req.body?.reason,
    });
    return res.status(201).json(result);
  } catch (error) { return sendErr(res, error, 'Unable to submit closure dispute.'); }
};

// ── Long Bookings (>8 hrs) Shift Handover ───────────────────────────────────
export const listBookingShifts = async (req, res) => {
  try {
    await assertChatParticipant({ bookingId: req.params.bookingId, user: req.user, helperId: req.helper?._id });
    const shifts = await getBookingShifts(req.params.bookingId);
    return res.json({ shifts });
  } catch (error) { return sendErr(res, error, 'Unable to load shift timeline.'); }
};

export const chooseShiftReplacement = async (req, res) => {
  try {
    const { replacementHelperId } = req.body || {};
    if (!mongoose.isValidObjectId(replacementHelperId)) return res.status(400).json({ message: 'Valid replacementHelperId is required.' });
    const shift = await selectReplacementWorker({
      bookingId: req.params.bookingId,
      bookerUserId: req.user._id,
      replacementHelperId,
    });
    return res.json({ shift });
  } catch (error) { return sendErr(res, error, 'Unable to select replacement worker.'); }
};

export const startShiftOverlap = async (req, res) => {
  try {
    const shift = await startBedsideHandoverOverlap({
      bookingId: req.params.bookingId,
      helperId: req.helper._id,
      actorUserId: req.user._id,
    });
    return res.json({ shift });
  } catch (error) { return sendErr(res, error, 'Unable to start bedside overlap.'); }
};

export const finishShiftHandover = async (req, res) => {
  try {
    const result = await completeShiftHandover({
      bookingId: req.params.bookingId,
      actorUserId: req.user._id,
      actorRole: req.user.role,
      familyConfirmedArrival: Boolean(req.body?.familyConfirmedArrival),
      handoverNotes: req.body?.handoverNotes || '',
    });
    return res.json(result);
  } catch (error) { return sendErr(res, error, 'Unable to complete shift handover.'); }
};

// ── 108-First Emergency Path & Ops Safety Desk ──────────────────────────────
export const raiseRekhaEmergency = async (req, res) => {
  try {
    await assertChatParticipant({ bookingId: req.params.bookingId, user: req.user, helperId: req.helper?._id });
    const incident = await triggerRekhaEmergency({
      bookingId: req.params.bookingId,
      user: req.user,
      called108First: Boolean(req.body?.called108First),
      gps: req.body?.gps || null,
      description: req.body?.description || '',
    });
    return res.status(201).json({ incident });
  } catch (error) { return sendErr(res, error, 'Unable to raise emergency alert.'); }
};

export const listAdminRekhaEmergencies = async (_req, res) => {
  try {
    const incidents = await RekhaEmergencyIncident.find()
      .populate({ path: 'booking', select: 'date slotStart department hospital visitStatus tripTimer patientSnapshot', populate: { path: 'hospital', select: 'name address' } })
      .populate({ path: 'helper', select: 'user locality', populate: { path: 'user', select: 'firstName lastName phone' } })
      .sort({ status: 1, createdAt: -1 })
      .limit(100)
      .lean();
    return res.json({ incidents });
  } catch (error) { return sendErr(res, error, 'Unable to load emergency incidents.'); }
};

export const handleAdminEmergencyUpdate = async (req, res) => {
  try {
    const incident = await updateRekhaEmergencyIncident({
      incidentId: req.params.incidentId,
      adminUserId: req.user._id,
      status: req.body?.status,
      note: req.body?.note || '',
      heroNominated: req.body?.heroNominated,
    });
    return res.json({ incident });
  } catch (error) { return sendErr(res, error, 'Unable to update emergency incident.'); }
};

// ── Two-Way Ratings & Complaints (Fake QR Refund-First) ─────────────────────
export const submitRekhaRating = async (req, res) => {
  try {
    const { booking, role } = await assertChatParticipant({ bookingId: req.params.bookingId, user: req.user, helperId: req.helper?._id });
    if (!booking.helper) return res.status(409).json({ message: 'No worker was assigned to this booking.' });
    const stars = Number(req.body?.stars);
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) return res.status(400).json({ message: 'Rating must be an integer from 1 to 5.' });

    const direction = role === 'Helper' ? 'helper_to_family' : 'booker_to_helper';
    const helperId = booking.helper._id || booking.helper;

    const rating = await RekhaRating.findOneAndUpdate(
      { booking: booking._id, direction },
      {
        $set: {
          helper: helperId,
          patient: booking.patient,
          raterUser: req.user._id,
          stars,
          tags: Array.isArray(req.body?.tags) ? req.body.tags.slice(0, 8) : [],
          comment: String(req.body?.comment || '').trim(),
        },
      },
      { new: true, upsert: true, runValidators: true },
    );

    if (direction === 'booker_to_helper') {
      const agg = await RekhaRating.aggregate([
        { $match: { helper: new mongoose.Types.ObjectId(helperId), direction: 'booker_to_helper' } },
        { $group: { _id: '$helper', avg: { $avg: '$stars' }, count: { $sum: 1 } } },
      ]);
      if (agg[0]) {
        await Helper.updateOne(
          { _id: helperId },
          { $set: { ratingAvg: Math.round(agg[0].avg * 10) / 10, ratingCount: agg[0].count } },
        );
      }
    }

    return res.status(201).json({ rating });
  } catch (error) { return sendErr(res, error, 'Unable to submit rating.'); }
};

export const createRekhaComplaint = async (req, res) => {
  try {
    const { booking } = await assertChatParticipant({ bookingId: req.params.bookingId, user: req.user });
    const category = req.body?.category || 'other';
    const description = String(req.body?.description || '').trim();
    if (!description) return res.status(400).json({ message: 'Complaint description is required.' });
    const isFakeQr = category === 'fake_qr';
    const complaint = await RekhaComplaint.create({
      booking: booking._id,
      helper: booking.helper?._id || booking.helper || null,
      filedBy: req.user._id,
      category,
      severity: isFakeQr || category === 'off_app_deal' ? 'critical' : 'medium',
      description,
      claimedLossPaise: Number.isSafeInteger(req.body?.claimedLossPaise) ? req.body.claimedLossPaise : 0,
      refundFirstRequired: isFakeQr,
      refundFirstStatus: isFakeQr ? 'pending_ops_refund' : 'not_applicable',
    });
    return res.status(201).json({ complaint });
  } catch (error) { return sendErr(res, error, 'Unable to submit complaint.'); }
};

export const listAdminRekhaComplaints = async (_req, res) => {
  try {
    const complaints = await RekhaComplaint.find()
      .populate({ path: 'booking', select: 'date slotStart department hospital status' })
      .populate({ path: 'helper', select: 'user locality verificationStatus penaltyBalancePaise', populate: { path: 'user', select: 'firstName lastName phone' } })
      .populate('filedBy', 'firstName lastName email')
      .sort({ severity: -1, createdAt: -1 })
      .limit(100)
      .lean();
    return res.json({ complaints });
  } catch (error) { return sendErr(res, error, 'Unable to load complaints.'); }
};

export const resolveAdminRekhaComplaint = async (req, res) => {
  try {
    const complaint = await RekhaComplaint.findById(req.params.complaintId);
    if (!complaint) return res.status(404).json({ message: 'Complaint not found.' });

    // Blueprint Slide 4, 7, 11: Fake QR must refund family FIRST before resolving/penalizing!
    if (req.body?.markFamilyRefunded === true) {
      complaint.refundFirstStatus = 'family_refunded';
      complaint.familyRefundedAt = new Date();
      complaint.familyRefundReference = String(req.body?.familyRefundReference || `OEJA-REFUND-${Date.now()}`).trim();
    }
    if (complaint.refundFirstRequired && req.body?.status === 'resolved' && complaint.refundFirstStatus !== 'family_refunded') {
      return res.status(409).json({
        code: 'FAKE_QR_REFUND_FIRST_REQUIRED',
        message: 'Fake QR policy requires refunding the family first before closing this complaint.',
      });
    }

    if (req.body?.workerAction && ['none', 'warning', 'penalty_applied', 'suspended'].includes(req.body.workerAction)) {
      complaint.workerAction = req.body.workerAction;
      if (complaint.helper && req.body.workerAction === 'suspended') {
        await Helper.updateOne({ _id: complaint.helper }, { $set: { isOnline: false, verificationStatus: 'Rejected', rejectionReason: `Suspended: ${complaint.category}` } });
      }
      if (complaint.helper && req.body.workerAction === 'penalty_applied' && Number.isSafeInteger(req.body.workerPenaltyPaise) && req.body.workerPenaltyPaise > 0) {
        complaint.workerPenaltyPaise = req.body.workerPenaltyPaise;
        await Helper.updateOne({ _id: complaint.helper }, { $inc: { penaltyBalancePaise: req.body.workerPenaltyPaise } });
      }
    }
    if (req.body?.opsNotes) complaint.opsNotes = String(req.body.opsNotes).trim();
    if (req.body?.status && ['open', 'investigating', 'resolved'].includes(req.body.status)) {
      complaint.status = req.body.status;
      if (complaint.status === 'resolved') {
        complaint.resolvedBy = req.user._id;
        complaint.resolvedAt = new Date();
      }
    }
    await complaint.save();
    return res.json({ complaint });
  } catch (error) { return sendErr(res, error, 'Unable to update complaint.'); }
};

// ── Insurance Claims (Blueprint Slide 8) ────────────────────────────────────
export const fileRekhaInsuranceClaim = async (req, res) => {
  try {
    const { booking, role } = await assertChatParticipant({ bookingId: req.params.bookingId, user: req.user, helperId: req.helper?._id });
    const coverType = req.body?.coverType;
    if (!['worker_accident', 'patient_liability', 'trip_damage'].includes(coverType)) {
      return res.status(400).json({ message: 'Valid coverType (worker_accident, patient_liability, trip_damage) is required.' });
    }
    const incidentDescription = String(req.body?.incidentDescription || '').trim();
    if (!incidentDescription) return res.status(400).json({ message: 'Incident description is required.' });

    const claim = await RekhaInsuranceClaim.create({
      booking: booking._id,
      helper: booking.helper?._id || booking.helper || null,
      filedBy: req.user._id,
      filedByRole: role,
      coverType,
      policyReference: booking.insurance?.policyReference || '',
      incidentDescription,
      photoUrls: Array.isArray(req.body?.photoUrls) ? req.body.photoUrls.slice(0, 10) : [],
      hospitalPaperUrls: Array.isArray(req.body?.hospitalPaperUrls) ? req.body.hospitalPaperUrls.slice(0, 10) : [],
      estimatedClaimPaise: Number.isSafeInteger(req.body?.estimatedClaimPaise) ? req.body.estimatedClaimPaise : 0,
    });
    await RekhaBooking.updateOne({ _id: booking._id }, { $set: { 'insurance.coverStatus': 'claim_open' } });
    return res.status(201).json({ claim });
  } catch (error) { return sendErr(res, error, 'Unable to submit insurance claim.'); }
};

export const listAdminInsuranceClaims = async (_req, res) => {
  try {
    const claims = await RekhaInsuranceClaim.find()
      .populate({ path: 'booking', select: 'date slotStart hospital insurance' })
      .populate({ path: 'helper', select: 'user locality', populate: { path: 'user', select: 'firstName lastName phone' } })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    return res.json({ claims });
  } catch (error) { return sendErr(res, error, 'Unable to load insurance claims.'); }
};

export const updateAdminInsuranceClaim = async (req, res) => {
  try {
    const claim = await RekhaInsuranceClaim.findById(req.params.claimId);
    if (!claim) return res.status(404).json({ message: 'Insurance claim not found.' });
    if (req.body?.status && ['submitted', 'under_review', 'insurer_filed', 'settled', 'rejected'].includes(req.body.status)) {
      claim.status = req.body.status;
      if (['settled', 'rejected'].includes(claim.status)) claim.resolvedAt = new Date();
    }
    if (req.body?.insurerClaimRef !== undefined) claim.insurerClaimRef = String(req.body.insurerClaimRef).trim();
    if (req.body?.opsNotes !== undefined) claim.opsNotes = String(req.body.opsNotes).trim();
    claim.reviewedBy = req.user._id;
    await claim.save();
    return res.json({ claim });
  } catch (error) { return sendErr(res, error, 'Unable to update insurance claim.'); }
};

// ── Worker Earnings & Payout Settlement Ledger (Blueprint Slide 4, 7, 11) ───
export const getMyHelperEarnings = async (req, res) => {
  try {
    const helper = await Helper.findOne({ user: req.user._id }).lean();
    if (!helper) return res.status(404).json({ message: 'Helper profile not found.' });
    const [completedBookings, payouts, currentConfig] = await Promise.all([
      RekhaBooking.find({ helper: helper._id, visitStatus: { $in: ['service_ended', 'completed', 'closed'] } })
        .select('date slotStart expectedHours durationMinutes finalBill priceSnapshot completedAt')
        .sort({ completedAt: -1 })
        .limit(100)
        .lean(),
      RekhaWorkerPayout.find({ helper: helper._id }).sort({ createdAt: -1 }).limit(24).lean(),
      getCurrentPricingConfig().catch(() => null),
    ]);
    const hc = getEffectiveHourlyConfig(currentConfig);
    const totalGrossPaise = completedBookings.reduce((sum, b) => sum + (b.finalBill?.workerGrossPaise || b.priceSnapshot?.totalAmountPaise || 0), 0);
    const totalPlatformFeePaise = completedBookings.reduce((sum, b) => sum + (b.finalBill?.platformFeePaise || Math.round(((b.priceSnapshot?.totalAmountPaise || 0) * hc.platformFeeBps) / 10000)), 0);
    const totalPaidOutPaise = payouts.filter((p) => p.status === 'paid').reduce((sum, p) => sum + p.netPayoutPaise, 0);
    const penaltyBalancePaise = helper.penaltyBalancePaise || 0;
    const pendingNetPaise = Math.max(0, totalGrossPaise - totalPlatformFeePaise - penaltyBalancePaise - totalPaidOutPaise);

    return res.json({
      summary: {
        payoutCycleDays: hc.payoutCycleDays,
        platformFeeBps: hc.platformFeeBps,
        completedTripsCount: completedBookings.length,
        totalGrossPaise,
        totalPlatformFeePaise,
        penaltyBalancePaise,
        totalPaidOutPaise,
        pendingNetPaise,
        workerOutOfPocketPaise: 0, // Blueprint invariant: Worker pays ₹0, ever!
      },
      payouts,
    });
  } catch (error) { return sendErr(res, error, 'Unable to load worker earnings.'); }
};

export const listAdminWorkerPayouts = async (_req, res) => {
  try {
    const payouts = await RekhaWorkerPayout.find()
      .populate({ path: 'helper', select: 'user locality penaltyBalancePaise', populate: { path: 'user', select: 'firstName lastName phone' } })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    return res.json({ payouts });
  } catch (error) { return sendErr(res, error, 'Unable to load worker payouts.'); }
};

export const createAdminWorkerPayout = async (req, res) => {
  try {
    const { helperId } = req.body || {};
    if (!mongoose.isValidObjectId(helperId)) return res.status(400).json({ message: 'Valid helperId is required.' });
    const helper = await Helper.findById(helperId);
    if (!helper) return res.status(404).json({ message: 'Helper not found.' });
    const currentConfig = await getCurrentPricingConfig().catch(() => null);
    const hc = getEffectiveHourlyConfig(currentConfig);
    const cycleDays = Number(req.body?.cycleDays) || hc.payoutCycleDays || 30;
    const periodEnd = new Date();
    const periodStart = new Date(periodEnd.getTime() - cycleDays * 86_400_000);

    const existingPaidBookingIds = (await RekhaWorkerPayout.find({ helper: helper._id }).select('bookingIds').lean())
      .flatMap((p) => p.bookingIds.map((id) => id.toString()));
    const bookings = await RekhaBooking.find({
      helper: helper._id,
      visitStatus: { $in: ['service_ended', 'completed', 'closed'] },
      _id: { $nin: existingPaidBookingIds },
    }).select('_id finalBill priceSnapshot').lean();

    const grossEarningsPaise = bookings.reduce((sum, b) => sum + (b.finalBill?.workerGrossPaise || b.priceSnapshot?.totalAmountPaise || 0), 0);
    const platformFeePaise = bookings.reduce((sum, b) => sum + (b.finalBill?.platformFeePaise || Math.round(((b.priceSnapshot?.totalAmountPaise || 0) * hc.platformFeeBps) / 10000)), 0);
    const penaltiesDeductedPaise = Math.min(Math.max(0, grossEarningsPaise - platformFeePaise), helper.penaltyBalancePaise || 0);
    const netPayoutPaise = Math.max(0, grossEarningsPaise - platformFeePaise - penaltiesDeductedPaise);

    const payout = await RekhaWorkerPayout.create({
      helper: helper._id,
      periodStart,
      periodEnd,
      cycleDays,
      bookingsCount: bookings.length,
      bookingIds: bookings.map((b) => b._id),
      grossEarningsPaise,
      platformFeePaise,
      penaltiesDeductedPaise,
      netPayoutPaise,
      status: 'pending',
      processedBy: req.user._id,
      notes: String(req.body?.notes || '').trim(),
    });

    if (penaltiesDeductedPaise > 0) {
      helper.penaltyBalancePaise = Math.max(0, (helper.penaltyBalancePaise || 0) - penaltiesDeductedPaise);
      await helper.save();
    }

    return res.status(201).json({ payout });
  } catch (error) { return sendErr(res, error, 'Unable to generate worker payout.'); }
};

export const markAdminWorkerPayoutPaid = async (req, res) => {
  try {
    const payout = await RekhaWorkerPayout.findByIdAndUpdate(
      req.params.payoutId,
      {
        $set: {
          status: 'paid',
          paidAt: new Date(),
          payoutReference: String(req.body?.payoutReference || `OEJA-PAYOUT-${Date.now()}`).trim(),
          processedBy: req.user._id,
        },
      },
      { new: true },
    );
    if (!payout) return res.status(404).json({ message: 'Payout not found.' });
    return res.json({ payout });
  } catch (error) { return sendErr(res, error, 'Unable to mark payout as paid.'); }
};

// ── Admin Ops & Safety Live Desk Overview ───────────────────────────────────
export const getAdminRekhaLiveDesk = async (_req, res) => {
  try {
    const [activeTrips, activeEmergencies, openComplaints, openClaims] = await Promise.all([
      RekhaBooking.find({
        status: 'confirmed',
        visitStatus: { $in: ['assigned', 'on_the_way', 'met_patient', 'checked_in', 'at_hospital', 'in_queue', 'in_progress', 'test_done', 'leaving'] },
      })
        .select('patient hospital hospitalName department date slotStart expectedHours serviceType visitStatus travelLog tripTimer insurance hasActiveEmergency shiftCount helper chatSession chatAuditConsent pickupAddress finalBill priceSnapshot')
        .populate('hospital', 'name address location')
        .populate({ path: 'helper', select: 'user locality isOejaHero', populate: { path: 'user', select: 'firstName lastName phone' } })
        .populate({ path: 'patient', select: 'user', populate: { path: 'user', select: 'firstName lastName' } })
        .sort({ hasActiveEmergency: -1, updatedAt: -1 })
        .limit(100)
        .lean(),
      RekhaEmergencyIncident.find({ status: { $ne: 'resolved' } }).sort({ createdAt: -1 }).limit(50).lean(),
      RekhaComplaint.find({ status: { $ne: 'resolved' } }).sort({ severity: -1, createdAt: -1 }).limit(50).lean(),
      RekhaInsuranceClaim.find({ status: { $nin: ['settled', 'rejected'] } }).sort({ createdAt: -1 }).limit(50).lean(),
    ]);

    return res.json({
      liveDesk: {
        activeTripsCount: activeTrips.length,
        activeEmergenciesCount: activeEmergencies.length,
        openComplaintsCount: openComplaints.length,
        fakeQrPendingCount: openComplaints.filter((c) => c.category === 'fake_qr' && c.refundFirstStatus !== 'family_refunded').length,
        openClaimsCount: openClaims.length,
        activeTrips,
        activeEmergencies,
        openComplaints,
        openClaims,
      },
    });
  } catch (error) { return sendErr(res, error, 'Unable to load Ops Live Desk.'); }
};

// ── Rekha Visit Photos -> Oeja Vault (source: 'rekha', ABHA: Nothing) ────────
export const uploadRekhaVisitPhotoToVault = async (req, res) => {
  try {
    const { booking } = await assertChatParticipant({
      bookingId: req.params.bookingId,
      user: req.user,
      helperId: req.helper?._id,
    });

    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ message: 'Visit photo file (JPEG or PNG) is required.' });
    }
    if (!['image/jpeg', 'image/png'].includes(req.file.mimetype)) {
      return res.status(400).json({ message: 'Rekha visit photos must be JPEG or PNG images.' });
    }

    const { record } = await ingestBufferToVault({
      patientId: booking.patient,
      buffer: req.file.buffer,
      mimeType: req.file.mimetype,
      type: 'Photo',
      source: 'rekha',
      title: String(req.body?.caption || `Rekha Visit Photo (${booking.date || 'Visit'})`).slice(0, 200),
      notes: String(req.body?.notes || '').slice(0, 500),
      uploadedBy: req.user._id,
      metadata: {
        rekhaBookingId: booking._id,
        visitStatus: booking.visitStatus,
      },
      req,
    });

    return res.status(201).json({
      message: 'Rekha visit photo saved privately to Oeja Vault (not shared on ABHA).',
      vaultRecord: record,
    });
  } catch (error) {
    return sendErr(res, error, 'Unable to upload Rekha visit photo to Vault.');
  }
};
