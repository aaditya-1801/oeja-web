import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

import FamilyLink from '../models/FamilyLink.js';
import Patient from '../models/Patient.js';
import User from '../models/User.js';
import AuditLog from '../models/AuditLog.js';
import {
  FamilyError,
  inviteAdult,
  cancelInvite,
  requestClaimOtp,
  verifyClaim,
  updateManagedProfile,
  updatePermissions,
  revokeLink,
} from '../services/family.service.js';

/**
 * Phase 6 tests — linked adults, profile claiming, permissions and revocation.
 *
 * The suite stubs model statics and the Mongo transaction wrapper, so it runs
 * without a database. The important assertions are about ORDER and POLICY:
 *  - D1: the OTP is consumed only after the transaction body completes.
 *  - D2: claim OTP requests never reveal whether an invitation exists.
 *  - D3: re-inviting resets the same link instead of failing.
 *  - D4: revoking an unclaimed invitation is a 409.
 *  - D5: an owner cannot edit a linked adult's profile.
 */

/* ── Test doubles ─────────────────────────────────────────────────────────── */

// A thenable query stub that supports any chain order the service uses
// (select/populate/sort/session/lean) and resolves to a fixed result.
const chain = (result) => {
  const query = {};
  for (const method of ['select', 'populate', 'sort', 'session', 'lean']) {
    query[method] = () => query;
  }
  query.then = (resolve, reject) => Promise.resolve(result).then(resolve, reject);
  return query;
};

const PHONE = '+919876543210';
const actor = {
  user: { _id: new mongoose.Types.ObjectId() },
  patient: { _id: new mongoose.Types.ObjectId() },
  ip: '127.0.0.1',
};

const makeOtpStore = (order = []) => ({
  send: async () => order.push('send'),
  verifyNonConsuming: async () => order.push('verify'),
  consume: async () => order.push('consume'),
});

let transactionCalls = 0;
const originalTransaction = mongoose.connection.transaction;
mongoose.connection.transaction = async (callback) => {
  transactionCalls += 1;
  return callback({ id: 'test-session' });
};

// Every test starts from a closed, no-data baseline so a missing stub can never
// silently hit a real collection.
test.beforeEach(() => {
  transactionCalls = 0;
  FamilyLink.findOne = () => chain(null);
  FamilyLink.findOneAndUpdate = async () => null;
  FamilyLink.create = async () => [];
  FamilyLink.updateOne = async () => ({ matchedCount: 0 });
  Patient.findOne = () => chain(null);
  Patient.updateOne = async () => ({ matchedCount: 0 });
  User.findOne = () => chain(null);
  AuditLog.create = async (documents) =>
    Array.isArray(documents) ? documents : [documents];
});

/* ── F4: invitations ──────────────────────────────────────────────────────── */

test('inviteAdult refuses to run without an OTP store', async () => {
  await assert.rejects(
    () => inviteAdult(actor, { phone: PHONE, relationship: 'parent' }, null),
    (error) => error instanceof FamilyError && error.status === 503 && error.code === 'FAMILY_OTP_UNAVAILABLE'
  );
  assert.equal(transactionCalls, 0);
});

test('re-inviting resets an existing revoked link (D3)', async () => {
  const invitedUser = new mongoose.Types.ObjectId();
  const invitedPatient = new mongoose.Types.ObjectId();
  const linkId = new mongoose.Types.ObjectId();

  User.findOne = () => chain({ _id: invitedUser, firstName: 'Asha' });
  Patient.findOne = () => chain({ _id: invitedPatient });
  FamilyLink.findOne = () => chain({ _id: linkId, status: 'revoked' });

  let updatePayload = null;
  FamilyLink.findOneAndUpdate = async (filter, update) => {
    updatePayload = update;
    return { _id: linkId, patient: invitedPatient };
  };

  const audits = [];
  AuditLog.create = async (documents) => {
    audits.push(...(Array.isArray(documents) ? documents : [documents]));
    return documents;
  };

  const sent = [];
  const otpStore = { send: async (phone) => sent.push(phone), verifyNonConsuming: async () => {}, consume: async () => {} };

  const result = await inviteAdult(actor, { phone: PHONE, relationship: 'parent' }, otpStore);

  // The response shape is identical for known and unknown accounts (D2), so it
  // must not expose a delivery/account-existence signal.
  assert.deepEqual(Object.keys(result).sort(), ['linkId', 'status']);
  assert.equal(result.status, 'invited');
  assert.deepEqual(sent, [PHONE]);

  // D3: the SAME document is re-armed, not duplicated.
  assert.ok(updatePayload.$set);
  assert.equal(updatePayload.$set.status, 'invited');
  assert.equal(updatePayload.$set.invitedPhone, PHONE);
  assert.equal(updatePayload.$set.acceptedAt, null);

  assert.ok(audits.some((entry) => entry.action === 'FAMILY_INVITE_REOPENED'));
  // Audit rows must never contain the phone number.
  assert.equal(JSON.stringify(audits).includes(PHONE), false);
});

test('inviting an already-linked adult is refused', async () => {
  User.findOne = () => chain({ _id: new mongoose.Types.ObjectId() });
  Patient.findOne = () => chain({ _id: new mongoose.Types.ObjectId() });
  FamilyLink.findOne = () => chain({ _id: new mongoose.Types.ObjectId(), status: 'active' });

  await assert.rejects(
    () => inviteAdult(actor, { phone: PHONE, relationship: 'parent' }, makeOtpStore()),
    (error) => error instanceof FamilyError && error.status === 409 && error.code === 'FAMILY_ALREADY_LINKED'
  );
  assert.equal(transactionCalls, 0);
});

test('inviting your own account is refused', async () => {
  User.findOne = () => chain({ _id: actor.user._id });

  await assert.rejects(
    () => inviteAdult(actor, { phone: PHONE, relationship: 'other' }, makeOtpStore()),
    (error) => error instanceof FamilyError && error.status === 400 && error.code === 'FAMILY_SELF_INVITE'
  );
  assert.equal(transactionCalls, 0);
});

test('an unknown phone creates a pending invite without sending an SMS', async () => {
  const linkId = new mongoose.Types.ObjectId();
  User.findOne = () => chain(null);
  FamilyLink.findOne = () => chain(null);
  FamilyLink.create = async () => [{ _id: linkId, patient: null }];

  const sent = [];
  const result = await inviteAdult(
    actor,
    { phone: PHONE, relationship: 'parent' },
    { send: async () => sent.push(PHONE) }
  );

  assert.deepEqual(Object.keys(result).sort(), ['linkId', 'status']);
  assert.equal(result.status, 'invited');
  assert.deepEqual(sent, [], 'no SMS may be sent to a phone with no account');
});

/* ── F5: claim OTP flow ───────────────────────────────────────────────────── */

test('claim OTP requests are enumeration-safe (D2)', async () => {
  const sent = [];
  const otpStore = { send: async (phone) => sent.push(phone) };

  // No pending invitation: identical response, no OTP.
  FamilyLink.findOne = () => chain(null);
  const first = await requestClaimOtp({ phone: PHONE, ip: actor.ip, otpStore });
  assert.match(first.message, /If this invitation is valid/);
  assert.deepEqual(sent, []);

  // Pending invitation: the response text is unchanged, and one OTP is sent.
  FamilyLink.findOne = () => chain({ _id: new mongoose.Types.ObjectId() });
  const second = await requestClaimOtp({ phone: PHONE, ip: actor.ip, otpStore });
  assert.equal(second.message, first.message);
  assert.deepEqual(sent, [PHONE]);
});

test('claim OTP requests validate the phone before any lookup', async () => {
  await assert.rejects(
    () => requestClaimOtp({ phone: 'not-a-phone', ip: actor.ip, otpStore: makeOtpStore() }),
    (error) => error instanceof FamilyError && error.status === 400 && error.code === 'VALIDATION_ERROR'
  );
});

test('claiming consumes the OTP only after the transaction completes (D1)', async () => {
  const linkId = new mongoose.Types.ObjectId();
  const managedPatientId = new mongoose.Types.ObjectId();
  const userId = new mongoose.Types.ObjectId();
  const order = [];

  const pendingLink = {
    _id: linkId,
    relationship: 'parent',
    patient: { _id: managedPatientId, user: null, name: 'Asha' },
  };

  FamilyLink.findOne = () => chain(pendingLink);
  User.findOne = () => chain({ _id: userId, firstName: 'Asha', lastName: 'Rao' });
  // The claimer has no profile yet, so the managed profile is promoted.
  Patient.findOne = () => chain(null);
  Patient.updateOne = async () => {
    order.push('promote');
    return { matchedCount: 1 };
  };

  let linkUpdate = null;
  FamilyLink.updateOne = async (filter, update) => {
    linkUpdate = update;
    order.push('commit-write');
    return { matchedCount: 1 };
  };

  const otpStore = makeOtpStore(order);
  const result = await verifyClaim({ phone: PHONE, otp: '123456', otpStore });

  assert.deepEqual(order, ['verify', 'promote', 'commit-write', 'consume']);
  assert.equal(result.status, 'active');
  assert.equal(result.promoted, true);

  // Invite secrets are removed in the same write that records consent.
  assert.equal(linkUpdate.$unset.invitedPhone, 1);
  assert.equal(linkUpdate.$unset.inviteTokenHash, 1);
});

test('a failed transaction leaves the OTP unconsumed (D1)', async () => {
  const linkId = new mongoose.Types.ObjectId();
  const managedPatientId = new mongoose.Types.ObjectId();
  const order = [];

  FamilyLink.findOne = () =>
    chain({
      _id: linkId,
      relationship: 'parent',
      patient: { _id: managedPatientId, user: null, name: 'Asha' },
    });
  User.findOne = () => chain({ _id: new mongoose.Types.ObjectId(), firstName: 'Asha' });
  Patient.findOne = () => chain(null);
  Patient.updateOne = async () => {
    throw new Error('database unavailable');
  };

  await assert.rejects(
    () => verifyClaim({ phone: PHONE, otp: '123456', otpStore: makeOtpStore(order) }),
    /database unavailable/
  );

  assert.deepEqual(order, ['verify']);
  assert.equal(order.includes('consume'), false);
});

test('claiming without a pending invitation does not consume the code', async () => {
  const order = [];
  FamilyLink.findOne = () => chain(null);

  await assert.rejects(
    () => verifyClaim({ phone: PHONE, otp: '123456', otpStore: makeOtpStore(order) }),
    (error) => error instanceof FamilyError && error.status === 404 && error.code === 'FAMILY_INVITE_NOT_FOUND'
  );

  assert.deepEqual(order, ['verify']);
  assert.equal(transactionCalls, 0);
});

/* ── F6: editing, permissions and revocation ──────────────────────────────── */

test('an owner cannot edit a linked adult profile (D5)', async () => {
  const patientId = new mongoose.Types.ObjectId();
  const adultUserId = new mongoose.Types.ObjectId();

  FamilyLink.findOne = () =>
    chain({
      _id: new mongoose.Types.ObjectId(),
      relationship: 'parent',
      patient: { _id: patientId, user: adultUserId },
    });

  await assert.rejects(
    () => updateManagedProfile(actor, patientId.toHexString(), { name: 'Changed' }),
    (error) =>
      error instanceof FamilyError &&
      error.status === 403 &&
      error.code === 'FAMILY_OWNER_CANNOT_EDIT_ADULT'
  );

  assert.equal(transactionCalls, 0);
});

test('revoking an unclaimed invitation is a 409 (D4)', async () => {
  const linkId = new mongoose.Types.ObjectId();
  FamilyLink.findOne = () =>
    chain({ _id: linkId, status: 'invited', relationship: 'parent', patient: null });

  await assert.rejects(
    () => revokeLink(actor, linkId.toHexString()),
    (error) =>
      error instanceof FamilyError && error.status === 409 && error.code === 'MANAGED_PROFILE_NOT_REVOCABLE'
  );

  assert.equal(transactionCalls, 0);
});

test('revoking an accepted link never mutates the claimed profile', async () => {
  const linkId = new mongoose.Types.ObjectId();
  const patientId = new mongoose.Types.ObjectId();
  let profileWrites = 0;

  FamilyLink.findOne = () =>
    chain({
      _id: linkId,
      status: 'active',
      relationship: 'parent',
      patient: { _id: patientId, user: new mongoose.Types.ObjectId() },
    });

  const audits = [];
  AuditLog.create = async (documents) => {
    audits.push(...(Array.isArray(documents) ? documents : [documents]));
    return documents;
  };
  FamilyLink.updateOne = async () => ({ matchedCount: 1 });
  Patient.updateOne = async () => {
    profileWrites += 1;
    return { matchedCount: 1 };
  };

  const result = await revokeLink(actor, linkId.toHexString());

  assert.equal(result.status, 'revoked');
  assert.equal(profileWrites, 0, 'a claimed profile must not be detached by the owner');
  assert.ok(audits.some((entry) => entry.action === 'FAMILY_LINK_REVOKED'));
});

test('permission updates merge with the stored grants', async () => {
  const linkId = new mongoose.Types.ObjectId();
  const patientId = new mongoose.Types.ObjectId();
  const linkedAdultUserId = actor.user._id; // Caller is the linked adult

  FamilyLink.findOne = () =>
    chain({
      _id: linkId,
      relationship: 'parent',
      patient: { _id: patientId, user: linkedAdultUserId },
      permissions: { viewRecords: true, bookAppointments: true, manageProfile: false },
    });

  let updatePayload = null;
  FamilyLink.updateOne = async (filter, update) => {
    updatePayload = update;
    return { matchedCount: 1 };
  };

  const result = await updatePermissions(actor, linkId.toHexString(), {
    bookAppointments: false,
  });

  assert.deepEqual(result.permissions, {
    viewRecords: true,
    bookAppointments: false,
    manageProfile: false,
  });
  assert.deepEqual(updatePayload.$set.permissions, result.permissions);
});

test('permission updates reject owner or non-linked-adult callers with 403 (D5(ii))', async () => {
  const linkId = new mongoose.Types.ObjectId();
  const patientId = new mongoose.Types.ObjectId();
  const otherUserId = new mongoose.Types.ObjectId();

  FamilyLink.findOne = () =>
    chain({
      _id: linkId,
      ownerUser: actor.user._id,
      relationship: 'parent',
      patient: { _id: patientId, user: otherUserId }, // Different from actor.user._id
      permissions: { viewRecords: true, bookAppointments: true, manageProfile: false },
    });

  await assert.rejects(
    () => updatePermissions(actor, linkId.toHexString(), { bookAppointments: false }),
    (error) => error instanceof FamilyError && error.status === 403 && error.code === 'NO_FAMILY_PERMISSION'
  );
});

test('claiming an invite rejects with 409 PHONE_ALREADY_REGISTERED after OTP verification (D2)', async () => {
  const otpStore = {
    verifyNonConsuming: async () => {}, // passes
    consume: async () => {},
  };

  const managedPatientId = new mongoose.Types.ObjectId();
  const existingSelfPatientId = new mongoose.Types.ObjectId();
  const userId = new mongoose.Types.ObjectId();

  FamilyLink.findOne = () =>
    chain({
      _id: new mongoose.Types.ObjectId(),
      status: 'invited',
      patient: { _id: managedPatientId, user: null },
    });

  User.findOne = () => chain({ _id: userId, authPhone: PHONE });
  Patient.findOne = () => chain({ _id: existingSelfPatientId, user: userId });

  await assert.rejects(
    () => verifyClaim({ phone: PHONE, otp: '123456', otpStore }),
    (error) =>
      error instanceof FamilyError &&
      error.status === 409 &&
      error.code === 'PHONE_ALREADY_REGISTERED'
  );
});

test('cancelling a pending invite removes the claimable identity', async () => {
  const linkId = new mongoose.Types.ObjectId();
  FamilyLink.findOne = () =>
    chain({ _id: linkId, status: 'invited', relationship: 'parent', patient: null });

  let updatePayload = null;
  FamilyLink.updateOne = async (filter, update) => {
    updatePayload = update;
    return { matchedCount: 1 };
  };

  const audits = [];
  AuditLog.create = async (documents) => {
    audits.push(...(Array.isArray(documents) ? documents : [documents]));
    return documents;
  };

  const result = await cancelInvite(actor, linkId.toHexString());

  assert.equal(result.status, 'revoked');
  assert.equal(updatePayload.$set.status, 'revoked');
  assert.equal(updatePayload.$unset.invitedPhone, 1);
  assert.ok(audits.some((entry) => entry.action === 'FAMILY_INVITE_CANCELLED'));
});

test.after(() => {
  mongoose.connection.transaction = originalTransaction;
});
