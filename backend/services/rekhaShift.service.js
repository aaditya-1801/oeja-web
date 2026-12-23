import User from '../models/User.js';
import { canServeRekhaService } from './rekhaServiceAccess.js';
import RekhaBooking from '../models/RekhaBooking.js';
import RekhaShift from '../models/RekhaShift.js';
import Helper from '../models/Helper.js';
import { getCurrentPricingConfig, getEffectiveHourlyConfig } from './rekhaPricing.service.js';
import { recordVisitStepDirect } from './visitStep.service.js';
import { emitRekhaEvent } from './rekhaNotification.service.js';

const eligibleReplacement = async (helperId, serviceType) => {
  const helper = await Helper.findOne({ _id: helperId, verificationStatus: 'Approved' }).lean();
  if (!canServeRekhaService(helper, serviceType)
      || !await User.exists({ _id: helper.user, role: 'Helper', status: 'Approved', isActive: { $ne: false } })) {
    throw Object.assign(new Error('The replacement worker is unavailable or lacks approval for this service.'), { status: 409 });
  }
  return helper;
};

export const getBookingShifts = async (bookingId) => RekhaShift.find({ booking: bookingId })
  .populate({ path: 'helper', select: 'user locality gender ratingAvg isOejaHero', populate: { path: 'user', select: 'firstName lastName' } })
  .populate({ path: 'replacementHelper', select: 'user locality gender ratingAvg isOejaHero', populate: { path: 'user', select: 'firstName lastName' } })
  .sort({ shiftNumber: 1 })
  .lean();

export const ensureActiveShift = async ({ booking, now = new Date() }) => {
  const existing = await RekhaShift.findOne({ booking: booking._id, status: { $in: ['active', 'handover_pending', 'overlap_in_progress'] } });
  if (existing) return existing;
  const currentConfig = await getCurrentPricingConfig().catch(() => null);
  const hc = getEffectiveHourlyConfig(currentConfig);
  const startedAt = booking.tripTimer?.startedAt || now;
  const maxEndAt = new Date(new Date(startedAt).getTime() + hc.maxContinuousShiftHours * 3_600_000);
  const shift = await RekhaShift.create({
    booking: booking._id,
    shiftNumber: 1,
    helper: booking.helper,
    plannedHours: Math.min(hc.maxContinuousShiftHours, booking.expectedHours || 8),
    startedAt,
    maxEndAt,
    status: 'active',
  });
  await RekhaBooking.updateOne({ _id: booking._id }, { $set: { activeShift: shift._id, shiftCount: 1 } });
  return shift;
};

/**
 * Blueprint Slide 3 & 6: Long booking (>8 hours) — Booker chooses replacement Worker B.
 */
export const selectReplacementWorker = async ({
  bookingId,
  bookerUserId,
  replacementHelperId,
  now = new Date(),
}) => {
  const booking = await RekhaBooking.findById(bookingId);
  if (!booking || booking.status !== 'confirmed') {
    throw Object.assign(new Error('Active confirmed booking not found.'), { status: 404 });
  }
  if (!booking.helper) {
    throw Object.assign(new Error('Booking does not have an active primary worker yet.'), { status: 409 });
  }
  if (booking.helper.toString() === String(replacementHelperId)) {
    throw Object.assign(new Error('Replacement worker must be a different Rekha worker while Worker A takes a 5-hour break.'), { status: 400 });
  }

  const replacement = await eligibleReplacement(replacementHelperId, booking.serviceType);
  if (replacement.breakUntil && new Date(replacement.breakUntil) > now) {
    throw Object.assign(new Error('Selected replacement worker is currently on a mandatory 5-hour break.'), { status: 409 });
  }

  const activeShift = await ensureActiveShift({ booking, now });
  activeShift.replacementHelper = replacement._id;
  activeShift.replacementChosenBy = bookerUserId;
  activeShift.status = 'handover_pending';
  activeShift.handover.alertSentAt = activeShift.handover.alertSentAt || now;
  await activeShift.save();

  await RekhaBooking.updateOne({ _id: booking._id }, { $set: { shiftAlertSentAt: now } });

  emitRekhaEvent({
    bookingId: String(booking._id),
    userIds: [booking.bookedBy, replacement.user],
    event: 'rekha:shift_replacement_selected',
    payload: {
      bookingId: String(booking._id),
      shiftId: String(activeShift._id),
      replacementHelperId: String(replacement._id),
      message: 'Replacement worker selected for shift handover. 5-minute bedside overlap required.',
    },
    notifyOps: true,
  });

  return activeShift.toObject();
};

/**
 * Blueprint Slide 6: Replacement Worker B arrives at bedside -> starts 5-minute overlap timer.
 */
export const startBedsideHandoverOverlap = async ({
  bookingId,
  helperId,
  actorUserId,
  now = new Date(),
}) => {
  const shift = await RekhaShift.findOne({
    booking: bookingId,
    replacementHelper: helperId,
    status: 'handover_pending',
  });
  if (!shift) {
    throw Object.assign(new Error('No pending shift handover found for this replacement worker.'), { status: 404 });
  }
  const booking = await RekhaBooking.findById(bookingId).select('serviceType status').lean();
  if (!booking || booking.status !== 'confirmed') throw Object.assign(new Error('Active confirmed booking not found.'), { status: 404 });
  await eligibleReplacement(helperId, booking.serviceType);
  const currentConfig = await getCurrentPricingConfig().catch(() => null);
  const hc = getEffectiveHourlyConfig(currentConfig);
  const overlapMs = (hc.handoverOverlapMinutes || 5) * 60_000;

  shift.status = 'overlap_in_progress';
  shift.handover.replacementArrivedAt = now;
  shift.handover.overlapStartedAt = now;
  shift.handover.minOverlapEndsAt = new Date(now.getTime() + overlapMs);
  await shift.save();

  await recordVisitStepDirect({
    bookingId,
    step: 'shift_handover_started',
    actorUserId,
    actorRole: 'Helper',
    occurredAt: now,
    note: `Replacement worker arrived at bedside. ${hc.handoverOverlapMinutes || 5}-minute overlap started.`,
  });

  emitRekhaEvent({
    bookingId: String(bookingId),
    event: 'rekha:handover_overlap_started',
    payload: {
      bookingId: String(bookingId),
      shiftId: String(shift._id),
      overlapStartedAt: now.toISOString(),
      minOverlapEndsAt: shift.handover.minOverlapEndsAt.toISOString(),
    },
    notifyOps: true,
  });

  return shift.toObject();
};

/**
 * Blueprint Slide 3, 6, 11: Complete shift handover.
 * GOLDEN SAFETY RULE: "Patient never left alone."
 * Worker A can leave ONLY IF:
 *   (a) Replacement Worker B has arrived AND the 5-minute bedside overlap is complete, OR
 *   (b) Family Booker has explicitly confirmed arrival at bedside.
 * Enforces mandatory 5-hour break on Worker A upon handover completion!
 */
export const completeShiftHandover = async ({
  bookingId,
  actorUserId,
  actorRole = 'Helper',
  familyConfirmedArrival = false,
  handoverNotes = '',
  now = new Date(),
}) => {
  const booking = await RekhaBooking.findById(bookingId);
  if (!booking) throw Object.assign(new Error('Booking not found.'), { status: 404 });

  const shift = await RekhaShift.findOne({
    booking: bookingId,
    status: { $in: ['active', 'handover_pending', 'overlap_in_progress'] },
  });
  if (!shift) throw Object.assign(new Error('No active shift found to hand over.'), { status: 404 });

  const currentConfig = await getCurrentPricingConfig().catch(() => null);
  const hc = getEffectiveHourlyConfig(currentConfig);
  const breakMs = (hc.mandatoryBreakHours || 5) * 3_600_000;

  if (familyConfirmedArrival && (actorRole === 'Patient' || actorRole === 'Admin')) {
    shift.handover.familyArrivalConfirmedAt = now;
    shift.handover.familyConfirmedBy = actorUserId;
  } else {
    if (!shift.replacementHelper || !shift.handover?.overlapStartedAt) {
      throw Object.assign(
        new Error('Patient cannot be left alone. Replacement worker must arrive and start the 5-minute bedside overlap, or family must confirm arrival.'),
        { status: 409, code: 'PATIENT_NEVER_LEFT_ALONE' },
      );
    }
    if (shift.handover.minOverlapEndsAt && now < new Date(shift.handover.minOverlapEndsAt)) {
      const remainingSeconds = Math.ceil((new Date(shift.handover.minOverlapEndsAt).getTime() - now.getTime()) / 1000);
      throw Object.assign(
        new Error(`5-minute bedside overlap is still in progress (${remainingSeconds}s remaining). Stay at the bedside until handover finishes.`),
        { status: 409, code: 'OVERLAP_IN_PROGRESS', remainingSeconds },
      );
    }
  }

  if (shift.replacementHelper) await eligibleReplacement(shift.replacementHelper, booking.serviceType);
  shift.status = 'handed_over';
  shift.endedAt = now;
  shift.handover.handoverCompletedAt = now;
  shift.handover.handoverNotes = String(handoverNotes || '').trim();
  await shift.save();

  // Enforce mandatory 5-hour break on outgoing Worker A
  const breakUntil = new Date(now.getTime() + breakMs);
  await Helper.updateOne(
    { _id: shift.helper },
    { $set: { breakUntil, isOnline: false, activeShiftBooking: null } },
  );

  let nextShift = null;
  if (shift.replacementHelper) {
    nextShift = await RekhaShift.create({
      booking: booking._id,
      shiftNumber: shift.shiftNumber + 1,
      helper: shift.replacementHelper,
      plannedHours: hc.maxContinuousShiftHours || 8,
      startedAt: now,
      maxEndAt: new Date(now.getTime() + (hc.maxContinuousShiftHours || 8) * 3_600_000),
      status: 'active',
    });
    booking.helper = shift.replacementHelper;
    if (booking.tripTimer) booking.tripTimer.lastKnownGps = undefined;
    booking.activeShift = nextShift._id;
    booking.shiftCount = nextShift.shiftNumber;
    await booking.save();
    await Helper.updateOne({ _id: shift.replacementHelper }, { $set: { activeShiftBooking: booking._id } });
  }

  await recordVisitStepDirect({
    bookingId: booking._id,
    step: 'shift_handed_over',
    actorUserId,
    actorRole,
    occurredAt: now,
    note: nextShift
      ? `Shift #${shift.shiftNumber} handed over to replacement worker. Worker A on mandatory ${hc.mandatoryBreakHours || 5}-hr break until ${breakUntil.toISOString()}.`
      : `Shift #${shift.shiftNumber} handed over to family at bedside. Worker A on mandatory ${hc.mandatoryBreakHours || 5}-hr break.`,
  });

  emitRekhaEvent({
    bookingId: String(booking._id),
    userIds: [booking.bookedBy],
    event: 'rekha:shift_handed_over',
    payload: {
      bookingId: String(booking._id),
      previousShift: shift.toObject(),
      nextShift: nextShift ? nextShift.toObject() : null,
      workerABreakUntil: breakUntil.toISOString(),
    },
    notifyOps: true,
  });

  return { previousShift: shift.toObject(), nextShift: nextShift ? nextShift.toObject() : null, workerABreakUntil: breakUntil };
};
