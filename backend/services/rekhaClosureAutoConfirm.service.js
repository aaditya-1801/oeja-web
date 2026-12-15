import mongoose from 'mongoose';
import RekhaBooking from '../models/RekhaBooking.js';
import Helper from '../models/Helper.js';
import RekhaComplaint from '../models/RekhaComplaint.js';
import {
  REKHA_CLOSURE_AUTO_CONFIRM_MS,
  REKHA_CLOSURE_REMINDER_1_MS,
  REKHA_CLOSURE_REMINDER_2_MS,
} from '../constants/rekha.js';
import { deactivateTripCover } from './rekhaInsurance.service.js';
import { postSystemChatMessage } from './rekhaChat.service.js';
import { recordVisitStepDirect } from './visitStep.service.js';
import { dispatchRekhaNotification, emitRekhaEvent } from './rekhaNotification.service.js';
import { startResilientWorkerLoop } from '../utils/rekhaWorkerLoop.js';
import logger from '../utils/logger.js';

/**
 * Confirms task closure after Helper tapped End Job (either explicitly by Booker,
 * auto-confirmed after 24h timeout, or resolved by Admin).
 * Turns Trip Insurance Cover OFF, marks trip completed, increments helper stats,
 * posts system audit card in chat, and notifies both Booker and Helper.
 */
export const confirmBookingJobClosure = async ({
  bookingId,
  actorUserId = null,
  actorRole = 'Patient',
  confirmationMode = 'booker_confirmed',
  now = () => new Date(),
}) => {
  const booking = await RekhaBooking.findById(bookingId).populate({ path: 'helper', select: 'user helperCode' });
  if (!booking) throw Object.assign(new Error('Booking not found.'), { status: 404 });

  if (actorRole === 'Patient' && String(booking.bookedBy) !== String(actorUserId)) {
    throw Object.assign(new Error('Only the booking owner can confirm task closure.'), { status: 403 });
  }

  if (['service_ended', 'completed', 'closed'].includes(booking.visitStatus)) {
    return { booking: booking.toObject(), alreadyConfirmed: true };
  }

  if (booking.visitStatus !== 'pending_closure_confirmation' && booking.visitStatus !== 'closure_disputed') {
    throw Object.assign(
      new Error(`Task closure cannot be confirmed while booking is in status "${booking.visitStatus}".`),
      { status: 409 },
    );
  }

  const occurredAt = now();
  booking.visitStatus = 'service_ended';
  booking.completedAt = booking.completedAt || occurredAt;
  booking.jobClosure = {
    ...(booking.jobClosure?.toObject ? booking.jobClosure.toObject() : (booking.jobClosure || {})),
    confirmedAt: occurredAt,
    confirmedBy: actorUserId || null,
    confirmationMode,
  };

  const coverOff = await deactivateTripCover({ booking, now: occurredAt }).catch(() => null);
  if (coverOff) booking.insurance = coverOff;

  await booking.save();

  if (booking.helper?._id || booking.helper) {
    await Helper.updateOne(
      { _id: booking.helper._id || booking.helper },
      { $inc: { completedTripsCount: 1 }, $set: { activeShiftBooking: null } },
    ).catch(() => {});
  }

  const isAuto = confirmationMode === 'auto_confirmed_24h';
  const stepName = isAuto ? 'closure_auto_confirmed' : 'closure_confirmed';
  const noteText = isAuto
    ? 'Task closure automatically confirmed after 24 hours with no dispute raised.'
    : 'Booker confirmed task completion and closure.';

  await recordVisitStepDirect({
    bookingId: booking._id,
    step: stepName,
    actorUserId: actorUserId || booking.bookedBy,
    actorRole: isAuto ? 'System' : actorRole,
    note: noteText,
  }).catch(() => {});

  const chatText = isAuto
    ? 'Task closure auto-confirmed after 24 hours without dispute. Trip Protection Cover is now OFF and final billing is finalized. Both parties may now confirm & close this chat.'
    : 'Task closure confirmed by Booker! Trip Protection Cover is now OFF and the job is marked complete. You can settle any extra balance, save documents to Oeja Vault, rate your helper, and close chat.';

  await postSystemChatMessage({
    booking,
    actorUserId: actorUserId || booking.bookedBy,
    text: chatText,
  }).catch(() => {});

  const helperUserId = booking.helper?.user || null;
  emitRekhaEvent({
    bookingId: String(booking._id),
    userIds: [booking.bookedBy, helperUserId].filter(Boolean),
    event: 'rekha:closure_confirmed',
    payload: {
      bookingId: String(booking._id),
      visitStatus: booking.visitStatus,
      confirmationMode,
      confirmedAt: occurredAt.toISOString(),
    },
    notifyOps: true,
  });

  await dispatchRekhaNotification({
    recipients: [helperUserId].filter(Boolean),
    type: 'RekhaJobClosure',
    title: isAuto ? 'Rekha Task Auto-Confirmed (24h)' : 'Booker Confirmed Task Closure',
    message: isAuto
      ? `Task for ${booking.hospitalName || 'Hospital Visit'} was auto-confirmed after 24h. Your payout is now eligible.`
      : `Booker confirmed completion of ${booking.hospitalName || 'Hospital Visit'}. Your trip is finalized and eligible for payout.`,
    bookingId: booking._id,
    actionUrl: '/helper/dashboard',
    priority: 'high',
    meta: { bookingId: String(booking._id), confirmationMode },
  });

  await dispatchRekhaNotification({
    recipients: [booking.bookedBy].filter(Boolean),
    type: 'RekhaJobClosure',
    title: isAuto ? 'Rekha Task Auto-Confirmed After 24 Hours' : 'Task Closure Confirmed',
    message: isAuto
      ? `No dispute was raised within 24 hours for ${booking.hospitalName || 'Hospital Visit'}, so task closure has been auto-confirmed.`
      : `You confirmed task closure for ${booking.hospitalName || 'Hospital Visit'}. Trip Protection Cover is now OFF.`,
    bookingId: booking._id,
    actionUrl: `/patient/rekha/bookings/${booking._id}`,
    priority: 'normal',
    meta: { bookingId: String(booking._id), confirmationMode },
    smsPhone: booking.patientSnapshot?.smsUpdatesPhone,
    smsStep: stepName,
  });

  return { booking: booking.toObject(), confirmed: true, confirmationMode };
};

/**
 * Allows the Booker to dispute task closure if the Helper marked End Job prematurely
 * or there was an unresolved issue. Holds helper payout and alerts Admin Ops urgently.
 */
export const disputeBookingJobClosure = async ({
  bookingId,
  actorUserId,
  reason = '',
  now = () => new Date(),
}) => {
  const cleanReason = String(reason || '').trim();
  if (!cleanReason) {
    throw Object.assign(new Error('Please describe the issue before disputing task closure.'), { status: 400 });
  }

  const booking = await RekhaBooking.findById(bookingId).populate({ path: 'helper', select: 'user helperCode' });
  if (!booking) throw Object.assign(new Error('Booking not found.'), { status: 404 });
  if (String(booking.bookedBy) !== String(actorUserId)) {
    throw Object.assign(new Error('Only the booking owner can dispute task closure.'), { status: 403 });
  }
  if (booking.visitStatus !== 'pending_closure_confirmation') {
    throw Object.assign(
      new Error('Task closure can only be disputed while awaiting closure confirmation.'),
      { status: 409 },
    );
  }

  const occurredAt = now();
  const complaint = await RekhaComplaint.create({
    booking: booking._id,
    helper: booking.helper?._id || booking.helper || null,
    filedBy: actorUserId,
    category: 'closure_dispute',
    severity: 'high',
    description: `Booker disputed job closure: ${cleanReason}`,
  });

  booking.visitStatus = 'closure_disputed';
  booking.jobClosure = {
    ...(booking.jobClosure?.toObject ? booking.jobClosure.toObject() : (booking.jobClosure || {})),
    disputedAt: occurredAt,
    disputedBy: actorUserId,
    disputeReason: cleanReason,
    disputeComplaintId: complaint._id,
    autoCloseAt: null, // Pause auto-confirmation while Ops investigates
  };
  await booking.save();

  await recordVisitStepDirect({
    bookingId: booking._id,
    step: 'closure_disputed',
    actorUserId,
    actorRole: 'Patient',
    note: `Closure disputed: ${cleanReason.slice(0, 320)}`,
  }).catch(() => {});

  await postSystemChatMessage({
    booking,
    actorUserId,
    text: `Booker disputed task closure: "${cleanReason}". Auto-closure is paused and Oeja Ops Desk has been alerted to review the chat & call audit log.`,
  }).catch(() => {});

  const helperUserId = booking.helper?.user || null;
  emitRekhaEvent({
    bookingId: String(booking._id),
    userIds: [booking.bookedBy, helperUserId].filter(Boolean),
    event: 'rekha:closure_disputed',
    payload: {
      bookingId: String(booking._id),
      visitStatus: 'closure_disputed',
      disputeReason: cleanReason,
      complaintId: String(complaint._id),
    },
    notifyOps: true,
  });

  await dispatchRekhaNotification({
    recipients: [helperUserId].filter(Boolean),
    type: 'RekhaJobClosure',
    title: 'Task Closure Disputed by Booker',
    message: `The booker raised an issue on closing ${booking.hospitalName || 'Hospital Visit'}: "${cleanReason}". Oeja Ops will review.`,
    bookingId: booking._id,
    actionUrl: '/helper/dashboard',
    priority: 'critical',
    notifyAdmins: true,
    meta: { bookingId: String(booking._id), complaintId: String(complaint._id) },
  });

  await dispatchRekhaNotification({
    recipients: [booking.bookedBy].filter(Boolean),
    type: 'RekhaJobClosure',
    title: 'Dispute Submitted — Oeja Ops Alerted',
    message: `Your closure dispute for ${booking.hospitalName || 'Hospital Visit'} has been logged (#${String(complaint._id).slice(-6).toUpperCase()}). Auto-close is paused.`,
    bookingId: booking._id,
    actionUrl: `/patient/rekha/bookings/${booking._id}`,
    priority: 'high',
    meta: { bookingId: String(booking._id), complaintId: String(complaint._id) },
  });

  return { booking: booking.toObject(), complaint: complaint.toObject(), disputed: true };
};

/**
 * Periodic worker tick:
 * 1. Sends reminder notifications at 15 min and 2 hours if Booker hasn't responded yet.
 * 2. Auto-confirms task closure once 24 hours have elapsed with no dispute.
 */
export const processPendingRekhaClosures = async ({ now = () => new Date() } = {}) => {
  if (mongoose.connection.readyState !== 1) return { reminded: 0, autoConfirmed: 0 };

  const current = now();
  const pending = await RekhaBooking.find({
    status: 'confirmed',
    visitStatus: 'pending_closure_confirmation',
    'jobClosure.requestedAt': { $ne: null },
  })
    .select('_id bookedBy hospitalName date slotStart jobClosure patientSnapshot')
    .limit(50)
    .lean();

  let reminded = 0;
  let autoConfirmed = 0;

  for (const item of pending) {
    const requestedAtMs = new Date(item.jobClosure.requestedAt).getTime();
    const autoCloseAtMs = item.jobClosure.autoCloseAt
      ? new Date(item.jobClosure.autoCloseAt).getTime()
      : requestedAtMs + REKHA_CLOSURE_AUTO_CONFIRM_MS;

    if (current.getTime() >= autoCloseAtMs) {
      try {
        await confirmBookingJobClosure({
          bookingId: item._id,
          actorUserId: item.bookedBy,
          actorRole: 'System',
          confirmationMode: 'auto_confirmed_24h',
          now: () => current,
        });
        autoConfirmed += 1;
      } catch (err) {
        logger.warn('Auto-confirm Rekha closure failed', { bookingId: String(item._id), error: err?.message });
      }
      continue;
    }

    const elapsedMs = current.getTime() - requestedAtMs;
    if (elapsedMs >= REKHA_CLOSURE_REMINDER_2_MS && !item.jobClosure.reminder2hSentAt) {
      await RekhaBooking.updateOne({ _id: item._id }, { $set: { 'jobClosure.reminder2hSentAt': current } });
      await dispatchRekhaNotification({
        recipients: [item.bookedBy],
        type: 'RekhaJobClosure',
        title: 'Reminder: Please Confirm Rekha Task Closure',
        message: `Your Rekha Helper ended the task for ${item.hospitalName || 'Hospital Visit'} 2 hours ago. Please confirm closure or report an issue (auto-confirms after 24h).`,
        bookingId: item._id,
        actionUrl: `/patient/rekha/bookings/${item._id}`,
        priority: 'high',
        smsPhone: item.patientSnapshot?.smsUpdatesPhone,
        smsStep: 'pending_closure_confirmation',
      }).catch(() => {});
      reminded += 1;
    } else if (elapsedMs >= REKHA_CLOSURE_REMINDER_1_MS && !item.jobClosure.reminder15mSentAt) {
      await RekhaBooking.updateOne({ _id: item._id }, { $set: { 'jobClosure.reminder15mSentAt': current } });
      await dispatchRekhaNotification({
        recipients: [item.bookedBy],
        type: 'RekhaJobClosure',
        title: 'Action Needed: Confirm Rekha Task Closure',
        message: `Your Rekha Helper marked ${item.hospitalName || 'Hospital Visit'} as ended. Please confirm task closure or report an issue.`,
        bookingId: item._id,
        actionUrl: `/patient/rekha/bookings/${item._id}`,
        priority: 'high',
      }).catch(() => {});
      reminded += 1;
    }
  }

  return { reminded, autoConfirmed };
};

export const startRekhaClosureAutoConfirmWorker = ({ intervalMs = 60_000 } = {}) => startResilientWorkerLoop({
  name: 'rekha-closure-auto-confirm',
  intervalMs,
  task: () => processPendingRekhaClosures(),
  loggerImpl: logger,
});
