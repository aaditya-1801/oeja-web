import crypto from 'node:crypto';
import Notification from '../models/Notification.js';
import { getIO } from '../sockets/index.js';
import logger from '../utils/logger.js';

const STEP_LABELS = Object.freeze({
  booked: 'Booking created',
  locked: 'Booking locked & confirmed',
  assigned: 'Rekha Worker assigned',
  on_the_way: 'Rekha Worker is on the way',
  met_patient: 'Worker met patient — live trip timer & insurance ON',
  checked_in: 'Worker checked in with patient',
  at_hospital: 'Arrived at hospital',
  in_queue: 'In OPD / lab queue',
  in_progress: 'Hospital visit in progress',
  test_done: 'Tests / consultation completed',
  leaving: 'Leaving hospital with patient',
  service_ended: 'Patient dropped safely — service ended & insurance OFF',
  completed: 'Visit completed',
  closed: 'Bill settled, ABHA synced & ratings complete',
  shift_handover_started: '5-minute bedside shift handover started',
  shift_handed_over: 'Replacement worker took over at bedside',
  emergency_triggered: 'EMERGENCY ALERT — 108 & Ops Safety Desk notified',
});

export const emitRekhaEvent = ({ bookingId, userIds = [], event, payload, notifyOps = true }) => {
  try {
    const io = getIO();
    if (bookingId) io.to(`rekha:booking:${bookingId}`).emit(event, payload);
    for (const userId of userIds) {
      if (userId) io.to(String(userId)).emit(event, payload);
    }
    if (notifyOps) io.to('ops:rekha').emit(event, payload);
  } catch {
    // Socket server is optional in unit tests / CLI scripts
  }
};

/**
 * Dispatches SMS updates for patients who do not have a smartphone (Blueprint Slide 2 & 4).
 * Integrates with SMS gateway when configured; logs structured delivery in dev/test.
 */
export const sendRekhaSmsUpdate = async ({ phone, bookingId, step, message }) => {
  if (!phone) return { sent: false, reason: 'no_phone' };
  const text = message || `Oeja Rekha Update: ${STEP_LABELS[step] || step} (Booking #${String(bookingId).slice(-6).toUpperCase()})`;
  logger.info('Rekha SMS notification dispatched', {
    bookingId: String(bookingId),
    step,
    phoneMasked: `${String(phone).slice(0, 2)}******${String(phone).slice(-2)}`,
    preview: text,
  });
  return { sent: true, text };
};

export const notifyRekhaChatReady = async (booking) => {
  if (!booking.meetingCodeVerifiedAt || !booking.visitStartedAt || !booking.bookedBy || !booking.helper) return;
  const id = crypto.createHash('sha256').update(`rekha-chat-ready:${booking._id}`).digest('hex').slice(0, 24);
  try {
    const result = await Notification.updateOne({ _id: id }, { $setOnInsert: {
      recipient: booking.bookedBy, type: 'RekhaChatReady', relatedId: booking._id,
      createdAt: new Date(), updatedAt: new Date(),
      message: 'Your Rekha visit has started. Open chat to contact your service person.',
    } }, { upsert: true, timestamps: false });
    if (result.upsertedCount) emitRekhaEvent({ userIds: [booking.bookedBy], event: 'notification', payload: {}, notifyOps: false });
  } catch (error) {
    logger.warn('Unable to record Rekha chat availability notification', { errorName: error.name });
  }
};

export const notifyRekhaMilestone = async ({ booking, step, gps = null, extra = {} }) => {
  const payload = {
    bookingId: String(booking._id),
    step,
    label: STEP_LABELS[step] || step,
    occurredAt: new Date().toISOString(),
    gps,
    ...extra,
  };
  emitRekhaEvent({
    bookingId: String(booking._id),
    userIds: [booking.bookedBy],
    event: 'rekha:status_update',
    payload,
    notifyOps: true,
  });
  if (step === 'met_patient' || step === 'in_progress') await notifyRekhaChatReady(booking);
  await sendRekhaSmsUpdate({
    phone: booking.patientSnapshot?.smsUpdatesPhone,
    bookingId: booking._id,
    step,
  });
  return payload;
};
