import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import RekhaBooking from '../models/RekhaBooking.js';
import VisitStep from '../models/VisitStep.js';
import { appendVisitStep } from './visitStep.service.js';
import { createMeetingCode, decryptMeetingCode, encryptMeetingCode, hashMeetingCode, verifyMeetingCode } from './rekhaMeetingCode.service.js';
import { withMongoTransaction } from './ledger.service.js';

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
    meetingCodeHash,
    meetingCodeEncrypted,
    meetingCodeAttempts: 0,
    meetingCodeLockedAt: null,
    meetingCodeVerifiedAt: null,
  }, $unset: { meetingCode: 1 } }, { session });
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
  if (!current || current.helper?.toString() !== helperId.toString() || current.status !== 'confirmed' || current.visitStatus !== 'assigned') {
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
      _id: bookingId, helper: helperId, status: 'confirmed', visitStatus: 'assigned',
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
    _id: bookingId, helper: helperId, status: 'confirmed', visitStatus: 'assigned',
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
    }, { $set: { visitStatus: targetStatus, [TRANSITION_TIMESTAMP[targetStatus]]: occurredAt } }, { session });
    if (changed.modifiedCount !== 1) throw conflict(`Visit cannot transition to ${targetStatus.replaceAll('_', ' ')} from its current state.`);
    await appendVisitStep({ bookingId, step: targetStatus, actorUserId, requestId: normalizedRequestId(requestId), occurredAt, VisitStepModel, session });
    return { visitStatus: targetStatus, occurredAt };
  });
};

export const getAuthorizedPatientMeetingCode = async ({ bookingId, patientIds, BookingModel = RekhaBooking }) => {
  if (!mongoose.isValidObjectId(bookingId)) return null;
  const booking = await BookingModel.findOne({ _id: bookingId, patient: { $in: patientIds }, status: 'confirmed', visitStatus: { $in: ['assigned', 'checked_in', 'in_progress', 'completed'] } })
    .select('+meetingCodeEncrypted visitStatus helper').lean();
  if (!booking?.helper || !booking.meetingCodeEncrypted) return null;
  return { meetingCode: decryptMeetingCode(booking.meetingCodeEncrypted), visitStatus: booking.visitStatus };
};
