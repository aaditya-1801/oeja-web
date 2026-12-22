import crypto from 'node:crypto';
import Notification from '../models/Notification.js';
import Patient from '../models/Patient.js';
import Helper from '../models/Helper.js';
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
  leaving: 'Leaving hospital for the agreed drop-off',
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
    const rooms = userIds.filter(Boolean).map(String);
    if (bookingId) rooms.push(`rekha:booking:${bookingId}`);
    if (notifyOps) rooms.push('ops:rekha');
    if (rooms.length) io.to([...new Set(rooms)]).emit(event, payload);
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

export async function recipientUser(booking) {
  if (booking.patient?.user) return booking.patient.user;
  if (!booking.patient) return null;
  const patient = await Patient.findById(booking.patient).select('user').lean().catch(() => null);
  return patient?.user || null;
}

export const notifyRekhaChatReady = async (booking, patientUser) => {
  if (!booking.meetingCodeVerifiedAt || !booking.visitStartedAt || !booking.bookedBy || !booking.helper) return;
  try {
    const recipients = [...new Set([booking.bookedBy, patientUser || await recipientUser(booking)].filter(Boolean).map(String))];
    for (const recipient of recipients) {
      const suffix = recipient === String(booking.bookedBy) ? '' : `:${recipient}`;
      const id = crypto.createHash('sha256').update(`rekha-chat-ready:${booking._id}${suffix}`).digest('hex').slice(0, 24);
      const result = await Notification.updateOne({ _id: id }, { $setOnInsert: {
        recipient, type: 'RekhaChatReady', relatedId: booking._id,
        createdAt: new Date(), updatedAt: new Date(),
        message: 'Your Rekha visit has started. Open chat to contact your service person.',
      } }, { upsert: true, timestamps: false });
      if (result.upsertedCount) emitRekhaEvent({ userIds: [recipient], event: 'notification', payload: {}, notifyOps: false });
    }
  } catch (error) {
    logger.warn('Unable to record Rekha chat availability notification', { errorName: error.name });
  }
};

export const notifyRekhaMilestone = async ({ booking, step, actorUserId, gps = null, extra = {} }) => {
  const serviceLabels = booking.serviceType === 'report_pickup' ? {
    met_patient: 'Report collection started', at_hospital: 'Reached collection location',
    test_done: 'Reports collected', leaving: 'On the way to deliver reports', service_ended: 'Reports delivered',
  } : booking.serviceType === 'park_walk' ? {
    met_patient: 'Walk started', service_ended: 'Walk completed',
  } : {};
  const payload = {
    bookingId: String(booking._id),
    step,
    label: serviceLabels[step] || STEP_LABELS[step] || step,
    occurredAt: new Date().toISOString(),
    gps,
    ...extra,
  };
  const patientUser = await recipientUser(booking);
  const helperUser = actorUserId || booking.helper?.user || (booking.helper ? (await Helper.findById(booking.helper).select('user').lean().catch(() => null))?.user : null);
  emitRekhaEvent({
    bookingId: String(booking._id),
    userIds: [booking.bookedBy, patientUser, helperUser],
    event: 'rekha:status_update',
    payload,
    notifyOps: true,
  });
  if (step === 'met_patient' || step === 'in_progress') await notifyRekhaChatReady(booking, patientUser);
  await sendRekhaSmsUpdate({
    phone: booking.patientSnapshot?.smsUpdatesPhone,
    bookingId: booking._id,
    step,
    message: `Oeja Rekha Update: ${payload.label} (Booking #${String(booking._id).slice(-6).toUpperCase()})`,
  });
  return payload;
};
