import test from 'node:test';
import assert from 'node:assert/strict';
import { createMeetingCode, decryptMeetingCode, encryptMeetingCode, hashMeetingCode, verifyMeetingCode } from '../services/rekhaMeetingCode.service.js';
import { acceptConfirmedBooking, getAuthorizedPatientMeetingCode, MAX_MEETING_CODE_ATTEMPTS, transitionVisit, verifyCodeAndCheckIn } from '../services/rekhaVisit.service.js';

const secret = 'local-test-secret-for-rekha-meeting-codes-32-bytes';
const helperId = '507f1f77bcf86cd799439012';
const actorId = '507f1f77bcf86cd799439013';
const bookingId = '507f1f77bcf86cd799439011';
const withSecret = (fn) => async (t) => {
  const old = process.env.REKHA_MEETING_CODE_SECRET;
  process.env.REKHA_MEETING_CODE_SECRET = secret;
  t.after(() => { if (old === undefined) delete process.env.REKHA_MEETING_CODE_SECRET; else process.env.REKHA_MEETING_CODE_SECRET = old; });
  await fn();
};
const session = { inTransaction: () => true };
const runTransaction = (callback) => callback(session);

test('meeting codes are random four-digit values, encrypted at rest, keyed for verification, and tamper-evident', withSecret(async () => {
  const code = createMeetingCode();
  assert.match(code, /^\d{4}$/);
  const encrypted = encryptMeetingCode(code);
  assert.notEqual(encrypted, code);
  assert.equal(decryptMeetingCode(encrypted), code);
  const digest = hashMeetingCode(code);
  assert.equal(verifyMeetingCode(code, digest), true);
  assert.equal(verifyMeetingCode('0000', `${digest.slice(0, -1)}0`), false);
  assert.equal(verifyMeetingCode('12345', digest), false);
}));

test('assignment creates code material and the assigned audit step atomically only for a confirmed held booking', withSecret(async () => {
  const current = { _id: bookingId, status: 'confirmed', capacityReservationState: 'held', helper: null, visitStatus: 'unassigned' };
  const events = [];
  const BookingModel = {
    findById() { const query = { select() { return this; }, session() { return this; }, async lean() { return { ...current }; } }; return query; },
    async updateOne(filter, update) {
      assert.equal(filter.status, 'confirmed'); assert.equal(filter.helper, null);
      assert.equal(update.$set.visitStatus, 'assigned');
      assert.match(update.$set.meetingCodeHash, /^[a-f0-9]{64}$/);
      assert.notEqual(update.$set.meetingCodeEncrypted, update.$set.meetingCodeHash);
      assert.equal(Object.hasOwn(update.$set, 'meetingCode'), false);
      Object.assign(current, update.$set);
      return { modifiedCount: 1 };
    },
  };
  const VisitStepModel = { async create(rows) { events.push(...rows); return rows; } };
  const result = await acceptConfirmedBooking({ bookingId, helperId, actorUserId: actorId, requestId: 'accept-1', BookingModel, VisitStepModel, transaction: runTransaction });
  assert.deepEqual(result, { alreadyAssigned: false });
  assert.equal(current.helper, helperId);
  assert.equal(current.visitStatus, 'assigned');
  assert.equal(decryptMeetingCode(current.meetingCodeEncrypted).length, 4);
  assert.equal(events.length, 1);
  assert.equal(events[0].step, 'assigned');
  assert.equal(events[0].actorUser, actorId);

  const repeated = await acceptConfirmedBooking({ bookingId, helperId, actorUserId: actorId, BookingModel, VisitStepModel, transaction: runTransaction });
  assert.deepEqual(repeated, { alreadyAssigned: true });
  assert.equal(events.length, 1);
}));

test('pending-payment booking cannot be assigned or receive a meeting code', async () => {
  let updateCount = 0;
  let eventCount = 0;
  const BookingModel = { findById: () => ({ select() { return this; }, async lean() { return { status: 'pending_payment', capacityReservationState: 'held', helper: null }; } }), updateOne: async () => { updateCount += 1; } };
  await assert.rejects(acceptConfirmedBooking({ bookingId, helperId, actorUserId: actorId, BookingModel, VisitStepModel: { create: async () => { eventCount += 1; } }, transaction: runTransaction }), { code: 'REKHA_VISIT_CONFLICT' });
  assert.equal(updateCount, 0);
  assert.equal(eventCount, 0);
});

test('a valid code checks in the assigned Helper and records the transition in the same transaction', withSecret(async () => {
  const code = '0427';
  const current = { _id: bookingId, helper: helperId, status: 'confirmed', visitStatus: 'assigned', meetingCodeHash: hashMeetingCode(code), meetingCodeAttempts: 0, meetingCodeLockedAt: null };
  const events = [];
  const BookingModel = {
    findById: () => ({ select() { return this; }, session() { return this; }, async lean() { return { ...current }; } }),
    async updateOne(filter, update) { assert.equal(filter.helper, helperId); Object.assign(current, update.$set); return { modifiedCount: 1 }; },
  };
  const result = await verifyCodeAndCheckIn({ bookingId, helperId, actorUserId: actorId, code, BookingModel, VisitStepModel: { create: async (rows) => { events.push(...rows); return rows; } }, transaction: runTransaction });
  assert.equal(result.verified, true);
  assert.equal(current.visitStatus, 'checked_in');
  assert.equal(events[0].step, 'checked_in');
}));

test('wrong meeting codes consume a bounded attempt and lock on the fifth failure with an audit event', withSecret(async () => {
  let current = { _id: bookingId, helper: helperId, status: 'confirmed', visitStatus: 'assigned', meetingCodeHash: hashMeetingCode('0427'), meetingCodeAttempts: MAX_MEETING_CODE_ATTEMPTS - 1, meetingCodeLockedAt: null };
  const events = [];
  const BookingModel = {
    findById: () => ({ select() { return this; }, session() { return this; }, async lean() { return { ...current }; } }),
    async updateOne(_filter, update) { current.meetingCodeAttempts += update.$inc.meetingCodeAttempts; Object.assign(current, update.$set || {}); return { modifiedCount: 1 }; },
  };
  const result = await verifyCodeAndCheckIn({ bookingId, helperId, actorUserId: actorId, code: '9999', BookingModel, VisitStepModel: { create: async (rows) => { events.push(...rows); return rows; } }, transaction: runTransaction });
  assert.equal(result.verified, false);
  assert.equal(result.locked, true);
  assert.equal(current.meetingCodeAttempts, 5);
  assert.ok(current.meetingCodeLockedAt instanceof Date);
  assert.equal(events[0].step, 'meeting_code_failed');
  assert.equal(events[0].attemptsRemaining, 0);
}));

test('visit transitions require checked-in then in-progress and reject out-of-order or repeated transitions', async () => {
  const current = { visitStatus: 'assigned' };
  const events = [];
  const BookingModel = { async updateOne(filter, update) {
    if (current.visitStatus !== filter.visitStatus) return { modifiedCount: 0 };
    current.visitStatus = update.$set.visitStatus;
    return { modifiedCount: 1 };
  } };
  const options = { bookingId, helperId, actorUserId: actorId, BookingModel, VisitStepModel: { create: async (rows) => { events.push(...rows); return rows; } }, transaction: runTransaction };
  await assert.rejects(transitionVisit({ ...options, targetStatus: 'in_progress' }), { code: 'REKHA_VISIT_CONFLICT' });
  current.visitStatus = 'checked_in';
  await transitionVisit({ ...options, targetStatus: 'in_progress' });
  await assert.rejects(transitionVisit({ ...options, targetStatus: 'in_progress' }), { code: 'REKHA_VISIT_CONFLICT' });
  await transitionVisit({ ...options, targetStatus: 'completed' });
  assert.equal(current.visitStatus, 'completed');
  assert.deepEqual(events.map((event) => event.step), ['in_progress', 'completed']);
});

test('Patient meeting-code lookup is scoped to authorized Patient IDs and confirmed assigned bookings', withSecret(async () => {
  let query;
  const encrypted = encryptMeetingCode('7314');
  const BookingModel = { findOne(where) { query = where; return { select() { return this; }, async lean() { return { helper: helperId, visitStatus: 'assigned', meetingCodeEncrypted: encrypted }; } }; } };
  const result = await getAuthorizedPatientMeetingCode({ bookingId, patientIds: ['patient-authorized'], BookingModel });
  assert.equal(result.meetingCode, '7314');
  assert.deepEqual(query.visitStatus.$in, ['assigned', 'on_the_way']);
  assert.equal(query.patient.$in[0], 'patient-authorized');
  assert.equal(query.status, 'confirmed');
}));
