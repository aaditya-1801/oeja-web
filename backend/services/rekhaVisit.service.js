import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import RekhaBooking from '../models/RekhaBooking.js';
import Helper from '../models/Helper.js';
import PatientFamilyAccess from '../models/PatientFamilyAccess.js';
import VisitStep from '../models/VisitStep.js';
import RekhaPayment from '../models/RekhaPayment.js';
import RekhaOperationsAlert from '../models/RekhaOperationsAlert.js';
import { appendVisitStep, recordVisitStepDirect } from './visitStep.service.js';
import { createMeetingCode, decryptMeetingCode, encryptMeetingCode, hashMeetingCode, verifyMeetingCode } from './rekhaMeetingCode.service.js';
import { withMongoTransaction } from './ledger.service.js';
import { activateTripCover, deactivateTripCover } from './rekhaInsurance.service.js';
import { calculateFinalTripBill, getBookingPricingConfig, getCurrentPricingConfig, getEffectiveHourlyConfig } from './rekhaPricing.service.js';
import { emitRekhaEvent, notifyRekhaMilestone, recipientUser } from './rekhaNotification.service.js';
import { REKHA_TRAVEL_MODES } from '../constants/rekha.js';

export const MAX_MEETING_CODE_ATTEMPTS = 5;
const normalizedRequestId = (value) => typeof value === 'string' && /^[A-Za-z0-9._:-]{1,128}$/.test(value) ? value : randomUUID();
const conflict = (message) => Object.assign(new Error(message), { code: 'REKHA_VISIT_CONFLICT' });

export const withVisitTransaction = async (callback) => {
  try {
    const db = mongoose.connection.db;
    if (!db) throw Object.assign(new Error('MongoDB is not connected.'), { code: 'VISIT_TRANSACTIONS_UNAVAILABLE' });
    const topology = await db.admin().command({ hello: 1 });
    if (!(topology.setName || topology.msg === 'isdbgrid') || topology.logicalSessionTimeoutMinutes === undefined) {
      throw Object.assign(new Error('Visit lifecycle requires MongoDB replica-set or sharded-cluster transaction support.'), { code: 'VISIT_TRANSACTIONS_UNAVAILABLE' });
    }
    return await withMongoTransaction(callback);
  } catch (error) {
    if (error.code === 20 || error.codeName === 'IllegalOperation' || /Transaction numbers are only allowed|transactions are not supported/i.test(error.message || '')) {
      throw Object.assign(new Error('Visit lifecycle requires MongoDB transaction support.'), { code: 'VISIT_TRANSACTIONS_UNAVAILABLE', cause: error });
    }
    throw error;
  }
};

export const acceptConfirmedBookingInSession = async ({
  bookingId, helperId, actorUserId, requestId, now = () => new Date(),
  BookingModel = RekhaBooking, VisitStepModel = VisitStep, session,
}) => {
  if (!session?.inTransaction?.()) throw new Error('Assignment requires an active MongoDB transaction.');
  const current = await BookingModel.findById(bookingId).session(session).lean();
  if (current?.helper?.toString() === helperId.toString() && current.status === 'confirmed') return { alreadyAssigned: true };
  if (!current || current.status !== 'confirmed' || current.capacityReservationState !== 'held' || current.helper || !['unassigned', null, undefined].includes(current.visitStatus)) {
    throw conflict('Another Helper accepted this booking or it is no longer eligible.');
  }
  const occurredAt = now();
  const eventRequestId = normalizedRequestId(requestId);
  const plaintextCode = createMeetingCode();
  const meetingCodeHash = hashMeetingCode(plaintextCode);
  const meetingCodeEncrypted = encryptMeetingCode(plaintextCode);
  const changed = await BookingModel.updateOne({
    _id: bookingId,
    status: 'confirmed',
    capacityReservationState: 'held',
    helper: null,
    visitStatus: { $in: ['unassigned', null] },
  }, { $set: {
    helper: helperId,
    visitStatus: 'assigned',
    assignedAt: occurredAt,
    workerAcceptedAt: occurredAt,
    meetingCodeHash,
    meetingCodeEncrypted,
    meetingCodeAttempts: 0,
    meetingCodeLockedAt: null,
    meetingCodeVerifiedAt: null,
  }, $unset: { meetingCode: 1, 'tripTimer.lastKnownGps': 1 } }, { session });
  if (changed.modifiedCount !== 1) throw conflict('Another Helper accepted this booking first.');
  await appendVisitStep({ bookingId, step: 'assigned', actorUserId, requestId: eventRequestId, occurredAt, VisitStepModel, session });
  return { alreadyAssigned: false };
};

export const acceptConfirmedBooking = async ({
  bookingId, helperId, actorUserId, requestId, now = () => new Date(),
  BookingModel = RekhaBooking, VisitStepModel = VisitStep, transaction = withVisitTransaction,
}) => {
  const preflight = await BookingModel.findById(bookingId).select('status capacityReservationState helper visitStatus').lean();
  if (preflight?.helper?.toString() === helperId.toString() && preflight.status === 'confirmed') return { alreadyAssigned: true };
  if (!preflight || preflight.status !== 'confirmed' || preflight.capacityReservationState !== 'held' || preflight.helper || !['unassigned', null, undefined].includes(preflight.visitStatus)) {
    throw conflict('This confirmed booking is not available for assignment.');
  }
  return transaction((session) => acceptConfirmedBookingInSession({ bookingId, helperId, actorUserId, requestId, now, BookingModel, VisitStepModel, session }));
};

export const verifyCodeAndCheckIn = async ({
  bookingId, helperId, actorUserId, code, requestId, now = () => new Date(),
  BookingModel = RekhaBooking, VisitStepModel = VisitStep, transaction = withVisitTransaction,
}) => transaction(async (session) => {
  const current = await BookingModel.findById(bookingId).select('helper status visitStatus meetingCodeAttempts meetingCodeLockedAt +meetingCodeHash').session(session).lean();
  if (!current || current.helper?.toString() !== helperId.toString() || current.status !== 'confirmed' || !['assigned', 'on_the_way'].includes(current.visitStatus)) {
    throw conflict('This assigned visit is not ready for check-in.');
  }
  if (current.meetingCodeLockedAt || current.meetingCodeAttempts >= MAX_MEETING_CODE_ATTEMPTS) {
    throw Object.assign(new Error('Meeting-code attempts are locked. Contact operations.'), { code: 'MEETING_CODE_LOCKED' });
  }
  if (!current.meetingCodeHash) throw conflict('Meeting-code verification is unavailable for this assignment.');
  const occurredAt = now();
  const eventRequestId = normalizedRequestId(requestId);
  if (!verifyMeetingCode(code, current.meetingCodeHash)) {
    const nextAttempts = current.meetingCodeAttempts + 1;
    const update = { $inc: { meetingCodeAttempts: 1 } };
    if (nextAttempts >= MAX_MEETING_CODE_ATTEMPTS) update.$set = { meetingCodeLockedAt: occurredAt };
    const changed = await BookingModel.updateOne({
      _id: bookingId, helper: helperId, status: 'confirmed', visitStatus: current.visitStatus,
      meetingCodeAttempts: current.meetingCodeAttempts, meetingCodeLockedAt: null,
    }, update, { session });
    if (changed.modifiedCount !== 1) throw conflict('Visit state changed; refresh and retry.');
    await appendVisitStep({
      bookingId, step: 'meeting_code_failed', actorUserId, requestId: eventRequestId,
      occurredAt, attemptsRemaining: Math.max(0, MAX_MEETING_CODE_ATTEMPTS - nextAttempts), VisitStepModel, session,
    });
    return { verified: false, locked: nextAttempts >= MAX_MEETING_CODE_ATTEMPTS, attemptsRemaining: Math.max(0, MAX_MEETING_CODE_ATTEMPTS - nextAttempts) };
  }

  const changed = await BookingModel.updateOne({
    _id: bookingId, helper: helperId, status: 'confirmed', visitStatus: current.visitStatus,
    meetingCodeHash: current.meetingCodeHash, meetingCodeAttempts: { $lt: MAX_MEETING_CODE_ATTEMPTS }, meetingCodeLockedAt: null,
  }, { $set: { visitStatus: 'checked_in', meetingCodeVerifiedAt: occurredAt, checkedInAt: occurredAt } }, { session });
  if (changed.modifiedCount !== 1) throw conflict('Visit state changed; refresh and retry.');
  await appendVisitStep({ bookingId, step: 'checked_in', actorUserId, requestId: eventRequestId, occurredAt, VisitStepModel, session });
  return { verified: true, visitStatus: 'checked_in', checkedInAt: occurredAt };
});

const NEXT_TRANSITION = Object.freeze({ in_progress: 'checked_in', completed: 'in_progress' });
const TRANSITION_TIMESTAMP = Object.freeze({ in_progress: 'visitStartedAt', completed: 'completedAt' });

export const transitionVisit = async ({
  bookingId, helperId, actorUserId, targetStatus, requestId, now = () => new Date(),
  BookingModel = RekhaBooking, VisitStepModel = VisitStep, transaction = withVisitTransaction,
}) => {
  const expectedStatus = NEXT_TRANSITION[targetStatus];
  if (!expectedStatus) throw Object.assign(new Error('Invalid visit transition.'), { code: 'INVALID_VISIT_TRANSITION' });
  return transaction(async (session) => {
    const occurredAt = now();
    const changed = await BookingModel.updateOne({
      _id: bookingId, helper: helperId, status: 'confirmed', visitStatus: expectedStatus,
      ...(targetStatus === 'in_progress' ? { meetingCodeVerifiedAt: { $ne: null } } : {}),
      ...(targetStatus === 'completed' ? { serviceType: { $in: ['park_walk', 'approved_addon'] } } : {}),
    }, { $set: { visitStatus: targetStatus, [TRANSITION_TIMESTAMP[targetStatus]]: occurredAt } }, { session });
    if (changed.modifiedCount !== 1) throw conflict(`Visit cannot transition to ${targetStatus.replaceAll('_', ' ')} from its current state.`);
    await appendVisitStep({ bookingId, step: targetStatus, actorUserId, requestId: normalizedRequestId(requestId), occurredAt, VisitStepModel, session });
    return { visitStatus: targetStatus, occurredAt };
  });
};

// ── Blueprint 10-Step Live Trip Pipeline + Insurance ON/OFF + Final Bill ─────
const BLUEPRINT_ALLOWED_FROM = Object.freeze({
  on_the_way: ['assigned'],
  met_patient: ['assigned', 'on_the_way', 'checked_in'],
  at_hospital: ['met_patient', 'checked_in', 'in_progress'],
  in_queue: ['at_hospital', 'met_patient', 'in_progress'],
  test_done: ['in_queue', 'at_hospital', 'in_progress'],
  leaving: ['test_done', 'in_queue', 'at_hospital', 'in_progress'],
  service_ended: ['leaving', 'test_done', 'at_hospital', 'met_patient', 'in_progress'],
});

export const advanceBlueprintVisitStatus = async ({
  bookingId,
  helperId,
  actorUserId,
  targetStatus,
  gps = null,
  travelMode = '',
  vehicleNumber = '',
  note = '',
  dropConfirmed = false,
  dropLocation = '',
  requestId = null,
  now = () => new Date(),
}) => {
  const allowedPrevious = BLUEPRINT_ALLOWED_FROM[targetStatus];
  if (!allowedPrevious) {
    throw Object.assign(new Error(`Unsupported visit status: ${targetStatus}`), { code: 'INVALID_VISIT_TRANSITION' });
  }

  const booking = await RekhaBooking.findOne({ _id: bookingId, helper: helperId, status: 'confirmed' }).select('+meetingCodeVerifiedAt');
  if (!booking) throw conflict('Active assigned booking not found for this worker.');
  if (booking.tripTimer?.endedAt || booking.completedAt) throw conflict('This visit has already ended.');
  const service = booking.serviceType || 'hospital_visit';
  const stage = booking.visitStatus;
  const walking = ['park_walk', 'approved_addon'].includes(service);
  const collecting = service === 'report_pickup';
  const invalidServiceStep = (walking && !['on_the_way', 'met_patient', 'service_ended'].includes(targetStatus))
    || (collecting && (targetStatus === 'in_queue'
      || (targetStatus === 'leaving' && !['at_hospital', 'test_done'].includes(stage))
      || (targetStatus === 'at_hospital' && !['met_patient', 'in_progress'].includes(stage))));
  if (invalidServiceStep || (!allowedPrevious.includes(stage) && !(walking && targetStatus === 'service_ended' && stage === 'in_queue'))) {
    throw conflict(`Cannot move from "${booking.visitStatus}" to "${targetStatus}".`);
  }

  const dropRequired = !['park_walk', 'approved_addon'].includes(booking.serviceType);
  const destination = String(booking.dropAddress?.text || '').trim() || (typeof dropLocation === 'string' ? dropLocation.trim() : '');
  if (targetStatus === 'met_patient' && (booking.visitStatus !== 'checked_in' || !booking.meetingCodeVerifiedAt)) {
    throw conflict('Verify the meeting code before starting the visit.');
  }
  if (targetStatus === 'service_ended' && dropRequired && (booking.visitStatus !== 'leaving' || dropConfirmed !== true || !destination || destination.length > 300)) {
    throw conflict('Confirm safe arrival at the agreed drop location before completing this visit.');
  }
  if (targetStatus === 'service_ended' && !booking.tripTimer?.startedAt && !booking.visitStartedAt) {
    throw conflict('Start the visit before completing it.');
  }
  const occurredAt = now();
  const updates = { visitStatus: targetStatus };
  if (targetStatus === 'service_ended' && dropRequired) {
    updates.dropConfirmedAt = occurredAt;
    if (!booking.dropAddress?.text?.trim()) updates['dropAddress.text'] = destination;
  }
  if (gps && Number.isFinite(gps.lat) && Number.isFinite(gps.lng)) {
    updates['tripTimer.lastKnownGps'] = { lat: gps.lat, lng: gps.lng, updatedAt: occurredAt };
  }

  // Blueprint Slide 3 & 8: Met patient -> log travel mode & vehicle #, start live timer, turn Insurance COVER ON
  if (targetStatus === 'met_patient') {
    const resolvedTravelMode = walking ? '' : travelMode || booking.preferredTravelMode || (collecting ? '' : 'cab');
    if (resolvedTravelMode) {
      if (!REKHA_TRAVEL_MODES.includes(resolvedTravelMode)) {
        throw Object.assign(new Error('Valid travel mode (cab, auto, ambulance, own_vehicle) is required.'), { code: 'INVALID_TRAVEL_MODE' });
      }
      updates.travelLog = {
        mode: resolvedTravelMode,
        vehicleNumber: String(vehicleNumber || '').trim().toUpperCase(),
        paidDirectlyByFamily: true,
        loggedAt: occurredAt,
        loggedBy: actorUserId,
      };
    }
    updates['tripTimer.startedAt'] = booking.tripTimer?.startedAt || occurredAt;
    updates.visitStartedAt = booking.visitStartedAt || occurredAt;
    updates.checkedInAt = booking.checkedInAt || occurredAt;
    updates.insurance = await activateTripCover({ booking, helperId, now: occurredAt });
  }

  // Blueprint Slide 4 & 8: Service ended -> stop timer, turn Insurance COVER OFF, generate itemized final bill
  if (targetStatus === 'service_ended') {
    const startedAt = booking.tripTimer?.startedAt || booking.visitStartedAt || occurredAt;
    const elapsedMinutes = Math.max(1, Math.ceil((occurredAt.getTime() - new Date(startedAt).getTime()) / 60_000));
    updates['tripTimer.startedAt'] = startedAt;
    updates['tripTimer.endedAt'] = occurredAt;
    updates['tripTimer.elapsedMinutes'] = elapsedMinutes;
    updates.completedAt = occurredAt;
    updates.insurance = await deactivateTripCover({ booking, now: occurredAt });

    const snapshot = booking.priceSnapshot;
    const pricing = await getBookingPricingConfig(snapshot);
    const packageFeePaise = ["half_day", "full_day"].includes(booking.durationCode) ? snapshot?.totalAmountPaise : null;
    const capturedPayments = await RekhaPayment.find({ booking: booking._id, captureState: 'captured' }).lean().catch(() => []);
    const upfrontPaidPaise = capturedPayments.reduce((sum, p) => sum + (p.capturedAmountPaise || 0), 0)
      || snapshot?.totalAmountPaise
      || 0;
    const bookedHours = booking.durationMinutes > 0 ? booking.durationMinutes / 60 : booking.expectedHours || 1;

    const bill = calculateFinalTripBill({
      bookedHours,
      startedAt,
      endedAt: occurredAt,
      offsetMinutes: booking.slotOffsetMinutes ?? 330,
      addons: booking.addons || [],
      upfrontPaidPaise,
      includeTripProtectionFee: snapshot?.pricingModel === 'hourly_v2',
      packageFeePaise,
      config: pricing,
    });

    updates.finalBill = {
      computedAt: occurredAt,
      ...bill,
    };

  }

  const updated = await RekhaBooking.findOneAndUpdate(
    { _id: booking._id, helper: helperId, status: 'confirmed', visitStatus: booking.visitStatus, 'tripTimer.endedAt': null, completedAt: null },
    { $set: updates },
    { new: true },
  ).select('+meetingCodeVerifiedAt').lean();
  if (!updated) throw conflict('Visit status changed. Refresh and try again.');
  if (targetStatus === 'service_ended') {
    await Helper.updateOne({ _id: helperId }, { $inc: { completedTripsCount: 1 }, $set: { activeShiftBooking: null } }).catch(() => {});
  }

  // A report pickup can confirm collection and begin delivery in one action.
  // Older clients submit "leaving" directly from the collection location.
  const collectionAndDeparture = collecting && stage === 'at_hospital' && targetStatus === 'leaving';
  await recordVisitStepDirect({
    bookingId: booking._id,
    step: targetStatus,
    actorUserId,
    actorRole: 'Helper',
    requestId: normalizedRequestId(requestId),
    occurredAt,
    gps,
    note: collectionAndDeparture && !note ? 'Reports collected and delivery started.' : note,
  });

  await notifyRekhaMilestone({
    booking: updated,
    step: targetStatus,
    actorUserId,
    gps,
    extra: {
      insurance: updated.insurance,
      travelLog: updated.travelLog,
      tripTimer: updated.tripTimer,
      finalBill: updated.finalBill,
    },
  });

  return updated;
};

export const updateWorkerTripLocation = async ({ bookingId, helperId, lat, lng }) => {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    throw Object.assign(new Error('Valid latitude and longitude are required.'), { code: 'INVALID_GPS' });
  }
  const updatedAt = new Date();
  const booking = await RekhaBooking.findOneAndUpdate(
    { _id: bookingId, helper: helperId, status: 'confirmed',
      visitStatus: { $in: ['on_the_way', 'checked_in', 'met_patient', 'at_hospital', 'in_queue', 'in_progress', 'test_done', 'leaving'] },
      'tripTimer.endedAt': null, completedAt: null },
    { $set: { 'tripTimer.lastKnownGps': { lat, lng, updatedAt } } },
    { new: true },
  ).lean();
  if (!booking) throw conflict('Active booking not found for GPS update.');

  await Helper.updateOne({ _id: helperId }, { $set: { currentLocation: { lat, lng, updatedAt } } }).catch(() => {});

  const trackingFamily = await PatientFamilyAccess.distinct('familyUser', {
    patient: booking.patient, revokedAt: null, canTrack: true,
  }).catch(() => []);
  emitRekhaEvent({
    bookingId: String(booking._id),
    userIds: [booking.bookedBy, await recipientUser(booking), ...trackingFamily],
    event: 'rekha:location_update',
    payload: { bookingId: String(booking._id) },
    notifyOps: true,
  });

  return { bookingId: booking._id, lat, lng, updatedAt };
};

/**
 * Blueprint Slide 2, 6, 11: Worker accept window cancellation rule.
 *   0–4 minutes after accepting -> Free cancel.
 *   After 4 minutes -> 4 hours' pay deducted from worker earnings!
 */
export const cancelAcceptedJobByWorker = async ({
  bookingId,
  helperId,
  actorUserId,
  reason = '',
  now = () => new Date(),
}) => {
  const booking = await RekhaBooking.findOne({
    _id: bookingId,
    helper: helperId,
    status: 'confirmed',
    visitStatus: { $in: ['assigned', 'on_the_way'] },
  });
  if (!booking) {
    throw conflict('Assigned booking cannot be cancelled in its current state.');
  }

  const occurredAt = now();
  const acceptedAt = booking.workerAcceptedAt || booking.assignedAt || occurredAt;
  const minutesSinceAccept = (occurredAt.getTime() - new Date(acceptedAt).getTime()) / 60_000;

  const currentConfig = await getCurrentPricingConfig().catch(() => null);
  const hc = getEffectiveHourlyConfig(currentConfig);
  const freeWindowMinutes = hc.workerFreeCancelWindowMinutes || 4;
  const withinFreeWindow = minutesSinceAccept <= freeWindowMinutes;

  const penaltyHours = withinFreeWindow || booking.isDemoPayment ? 0 : (hc.workerLateCancelPenaltyHours || 4);
  const penaltyPaise = penaltyHours * hc.upToThreeHoursDayPaise; // e.g., 4 × ₹100 = ₹400

  booking.helper = null;
  if (booking.tripTimer) booking.tripTimer.lastKnownGps = undefined;
  booking.visitStatus = 'unassigned';
  booking.assignmentState = 'pending';
  booking.assignmentNextActionAt = occurredAt;
  booking.workerAcceptedAt = null;
  await booking.save();

  if (penaltyPaise > 0) {
    await Helper.updateOne({ _id: helperId }, { $inc: { penaltyBalancePaise: penaltyPaise } });
  }

  await recordVisitStepDirect({
    bookingId: booking._id,
    step: 'worker_cancelled_accepted',
    actorUserId,
    actorRole: 'Helper',
    requestId: randomUUID(),
    occurredAt,
    note: withinFreeWindow
      ? `Worker cancelled within ${freeWindowMinutes}-min free window. ${reason}`.trim()
      : `Worker cancelled after ${Math.round(minutesSinceAccept)} min — ${penaltyHours} hrs pay (₹${penaltyPaise / 100}) deducted. ${reason}`.trim(),
  });

  await RekhaOperationsAlert.create({
    booking: booking._id,
    type: 'ASSIGNMENT_OFFERS_EXHAUSTED',
    requestId: `worker-cancel:${booking._id}:${occurredAt.getTime()}`,
    offerCount: booking.assignmentOfferCount || 1,
    occurredAt,
  }).catch(() => {});

  emitRekhaEvent({
    bookingId: String(booking._id),
    userIds: [booking.bookedBy, await recipientUser(booking), actorUserId],
    event: 'rekha:worker_cancelled',
    payload: {
      bookingId: String(booking._id),
      withinFreeWindow,
      penaltyPaise,
      message: 'Assigned worker cancelled. Choose a replacement worker or wait for Ops reassignment.',
    },
    notifyOps: true,
  });

  return {
    cancelled: true,
    withinFreeWindow,
    minutesSinceAccept: Math.round(minutesSinceAccept * 10) / 10,
    penaltyHours,
    penaltyPaise,
  };
};

export const getAuthorizedPatientMeetingCode = async ({ bookingId, patientIds, BookingModel = RekhaBooking }) => {
  if (!mongoose.isValidObjectId(bookingId)) return null;
  const booking = await BookingModel.findOne({ _id: bookingId, patient: { $in: patientIds }, status: 'confirmed', visitStatus: { $in: ['assigned', 'on_the_way'] } })
    .select('+meetingCodeEncrypted visitStatus helper').lean();
  if (!booking?.helper || !booking.meetingCodeEncrypted) return null;
  return { meetingCode: decryptMeetingCode(booking.meetingCodeEncrypted), visitStatus: booking.visitStatus };
};
