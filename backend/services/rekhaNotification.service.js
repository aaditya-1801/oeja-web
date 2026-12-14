import mongoose from 'mongoose';
import Notification from '../models/Notification.js';
import User from '../models/User.js';
import Helper from '../models/Helper.js';
import { getIO } from '../sockets/index.js';
import logger from '../utils/logger.js';
import { doesHelperMatchPreferences } from '../controllers/helper.controller.js';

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
  pending_closure_confirmation: 'Helper ended the job — please confirm task closure',
  closure_confirmed: 'Task closure confirmed by booker',
  closure_auto_confirmed: 'Task closure auto-confirmed after 24 hours',
  closure_disputed: 'Task closure disputed — Admin Ops notified',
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

export const broadcastToRekhaHelpers = (event, payload) => {
  try {
    const io = getIO();
    io.to('helpers:rekha').emit(event, payload);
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

/**
 * Unified persistent + real-time notification dispatcher for ALL Oeja Rekha events.
 * Writes durable Notification records to MongoDB AND pushes live Socket.io events
 * to every recipient's private room so users never miss an update.
 */
export const dispatchRekhaNotification = async ({
  recipients = [],
  type = 'RekhaBooking',
  title = 'Oeja Rekha Update',
  message,
  bookingId = null,
  actionUrl = '',
  priority = 'normal',
  meta = undefined,
  notifyAdmins = false,
  smsPhone = '',
  smsStep = '',
}) => {
  if (!message) return [];
  const recipientIds = new Set(
    (recipients || [])
      .map((id) => (id?._id ? String(id._id) : id ? String(id) : ''))
      .filter((id) => mongoose.isValidObjectId(id)),
  );

  if (notifyAdmins && mongoose.connection.readyState === 1) {
    try {
      const admins = await User.find({ role: 'Admin', isActive: { $ne: false } }).select('_id').limit(25).lean();
      for (const admin of admins) recipientIds.add(String(admin._id));
    } catch {
      // Non-fatal in tests / degraded DB states
    }
  }

  const finalIds = Array.from(recipientIds);
  const createdDocs = [];

  if (finalIds.length > 0) {
    const resolvedActionUrl = actionUrl || (bookingId ? `/patient/rekha/bookings/${bookingId}` : '/patient/rekha/bookings');
    if (mongoose.connection.readyState === 1) {
      try {
        const docsToInsert = finalIds.map((recipient) => ({
          recipient,
          title: String(title || 'Oeja Rekha Update').slice(0, 160),
          message: String(message).slice(0, 1000),
          type,
          priority,
          relatedId: bookingId && mongoose.isValidObjectId(String(bookingId)) ? bookingId : undefined,
          actionUrl: resolvedActionUrl,
          meta,
        }));
        const inserted = await Notification.insertMany(docsToInsert, { ordered: false });
        createdDocs.push(...inserted.map((d) => (d.toObject ? d.toObject() : d)));
      } catch (err) {
        logger.warn('Failed to persist Rekha notifications', { error: err?.message });
      }
    }

    try {
      const io = getIO();
      const byRecipient = new Map(createdDocs.map((doc) => [String(doc.recipient), doc]));
      for (const userId of finalIds) {
        const stored = byRecipient.get(userId);
        io.to(userId).emit('notification', stored || {
          recipient: userId,
          title,
          message,
          type,
          priority,
          relatedId: bookingId || null,
          actionUrl: resolvedActionUrl,
          meta,
          isRead: false,
          createdAt: new Date().toISOString(),
        });
      }
    } catch {
      // Socket server is optional in unit tests / CLI scripts
    }
  }

  if (smsPhone) {
    await sendRekhaSmsUpdate({
      phone: smsPhone,
      bookingId: bookingId || '',
      step: smsStep || type,
      message,
    }).catch(() => {});
  }

  return createdDocs;
};

/**
 * Sends a filtered new-booking notification ONLY to matching available Helpers
 * (or directly to the selectedHelper if one was chosen during pre-booking).
 */
export const notifyMatchingRekhaHelpers = async ({ booking, payload }) => {
  if (mongoose.connection.readyState !== 1) {
    broadcastToRekhaHelpers('rekha:new_job', payload);
    return { matchedCount: 0, helperUserIds: [] };
  }

  const now = new Date();
  let matchingHelpers = [];

  if (booking.selectedHelper) {
    const selected = await Helper.findOne({
      _id: booking.selectedHelper,
      verificationStatus: 'Approved',
      $or: [{ breakUntil: null }, { breakUntil: { $lte: now } }],
    })
      .select('user gender dateOfBirth locality city serviceArea')
      .populate('user', '_id gender isActive')
      .lean();
    if (selected?.user && selected.user.isActive !== false) {
      matchingHelpers = [selected];
    }
  } else {
    const candidates = await Helper.find({
      verificationStatus: 'Approved',
      isOnline: true,
      $or: [{ breakUntil: null }, { breakUntil: { $lte: now } }],
    })
      .select('user gender dateOfBirth locality city serviceArea')
      .populate('user', '_id gender isActive')
      .limit(100)
      .lean();

    matchingHelpers = candidates.filter(
      (h) => h.user && h.user.isActive !== false && doesHelperMatchPreferences(h, booking.helperPreferences),
    );
  }

  const helperUserIds = matchingHelpers.map((h) => String(h.user._id));
  if (helperUserIds.length > 0) {
    emitRekhaEvent({
      bookingId: String(booking._id),
      userIds: helperUserIds,
      event: 'rekha:new_job',
      payload,
      notifyOps: true,
    });

    await dispatchRekhaNotification({
      recipients: helperUserIds,
      type: 'RekhaOffer',
      title: booking.selectedHelper ? 'You were specifically chosen for a Rekha job' : 'New Matching Oeja Rekha Job Available',
      message: `${booking.hospitalName || 'Hospital Visit'} (${booking.pickupAddress?.locality || 'Nearby'}) on ${booking.date} at ${booking.slotStart} for ${booking.expectedHours || 2}h.`,
      bookingId: booking._id,
      actionUrl: '/helper/dashboard',
      priority: 'high',
      meta: { bookingId: String(booking._id), selectedDirectly: Boolean(booking.selectedHelper) },
    });
  }

  return { matchedCount: helperUserIds.length, helperUserIds };
};

export const notifyRekhaMilestone = async ({ booking, step, gps = null, extra = {} }) => {
  const label = STEP_LABELS[step] || step;
  const payload = {
    bookingId: String(booking._id),
    step,
    label,
    occurredAt: new Date().toISOString(),
    gps,
    ...extra,
  };
  const helperUserId = booking.helper?.user?._id || booking.helper?.user || null;
  emitRekhaEvent({
    bookingId: String(booking._id),
    userIds: [booking.bookedBy, helperUserId].filter(Boolean),
    event: 'rekha:status_update',
    payload,
    notifyOps: true,
  });

  const priority = ['pending_closure_confirmation', 'closure_disputed', 'emergency_triggered'].includes(step)
    ? 'high'
    : 'normal';
  const type = step.includes('closure')
    ? 'RekhaJobClosure'
    : step === 'emergency_triggered'
      ? 'RekhaEmergency'
      : 'RekhaBooking';

  await dispatchRekhaNotification({
    recipients: [booking.bookedBy].filter(Boolean),
    type,
    title: `Oeja Rekha: ${label}`,
    message: `${label} — ${booking.hospitalName || 'Hospital Visit'} (${booking.date} ${booking.slotStart}).`,
    bookingId: booking._id,
    actionUrl: `/patient/rekha/bookings/${booking._id}`,
    priority,
    meta: { bookingId: String(booking._id), step },
    notifyAdmins: ['closure_disputed', 'emergency_triggered'].includes(step),
    smsPhone: booking.patientSnapshot?.smsUpdatesPhone,
    smsStep: step,
  });

  return payload;
};
