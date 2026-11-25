import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

import Patient from '../models/Patient.js';
import FamilyLink from '../models/FamilyLink.js';
import AuditLog from '../models/AuditLog.js';
import {
  actingFor,
  requirePermission,
  actingForIfPatient,
  requirePermissionIfPatient,
} from '../middleware/family.middleware.js';
import { describeActingContext, toPublicProfile } from '../services/family.service.js';

/**
 * Phase 5 tests — managed profiles and context switching.
 *
 * These are dependency-free unit tests: schema invariants are inspected on the
 * Mongoose schemas directly, and the middleware is exercised with stubbed model
 * statics. No database or network connection is required, so the suite can run
 * in CI with `node backend/scripts/test-family-phase5.mjs`.
 */

/* ── F1: schema invariants ─────────────────────────────────────────────────── */

test('Patient.user is optional and defaults to "no account"', () => {
  const path = Patient.schema.path('user');

  // A managed profile exists before its owner registers, so `user` cannot be
  // required any more (S2).
  assert.equal(path.isRequired, false);
  // Without a default, Mongoose would store `undefined`; the partial index is
  // written against a real `null`, so the default matters.
  assert.equal(path.defaultValue?.(), null);
});

test('Patient carries the managed-profile fields', () => {
  for (const field of ['name', 'isMinor', 'managedBy']) {
    assert.ok(Patient.schema.path(field), `Patient.${field} should exist`);
  }
  assert.equal(Patient.schema.path('isMinor').defaultValue, false);
  assert.equal(Patient.schema.path('managedBy').options.ref, 'User');
  // Reuse the existing field instead of adding a duplicate `dob`.
  assert.ok(Patient.schema.path('dateOfBirth'));
  assert.equal(Patient.schema.path('dob'), undefined);
});

test('Patient.user uniqueness is partial on real ObjectIds', () => {
  const entry = Patient.schema
    .indexes()
    .find(([keys]) => keys.user === 1 && Object.keys(keys).length === 1);

  assert.ok(entry, 'a user index must exist');
  const [, options] = entry;
  assert.equal(options.unique, true);
  // Without the partial filter only ONE profile could ever have user: null,
  // breaking every additional managed profile.
  assert.deepEqual(options.partialFilterExpression, { user: { $type: 'objectId' } });
});

test('FamilyLink indexes support one link per owner/profile and phone claims', () => {
  const indexes = FamilyLink.schema.indexes();

  const pair = indexes.find(
    ([keys]) => keys.ownerUser === 1 && keys.patient === 1
  );
  assert.ok(pair, 'ownerUser+patient index must exist');
  assert.equal(pair[1].unique, true);
  assert.deepEqual(pair[1].partialFilterExpression, { patient: { $type: 'objectId' } });

  const claim = indexes.find(
    ([keys]) => keys.invitedPhone === 1 && keys.status === 1
  );
  assert.ok(claim, 'invitedPhone+status index must exist');
});

test('FamilyLink status and permission defaults are safe', () => {
  assert.deepEqual(FamilyLink.schema.path('status').enumValues, [
    'invited',
    'pending',
    'active',
    'declined',
    'revoked',
  ]);
  assert.equal(FamilyLink.schema.path('status').defaultValue, 'active');

  // Deny by default: all permissions are false unless explicitly granted.
  assert.equal(FamilyLink.schema.path('permissions.viewRecords').defaultValue, false);
  assert.equal(FamilyLink.schema.path('permissions.bookAppointments').defaultValue, false);
  assert.equal(FamilyLink.schema.path('permissions.manageProfile').defaultValue, false);

  // Invite secrets must never be returned by an ordinary query.
  assert.equal(FamilyLink.schema.path('invitedPhone').options.select, false);
  assert.equal(FamilyLink.schema.path('inviteTokenHash'), undefined);
});

/* ── F2: actingFor middleware ──────────────────────────────────────────────── */

const hex = () => new mongoose.Types.ObjectId().toHexString();
const selfUserId = new mongoose.Types.ObjectId();
const selfPatientId = new mongoose.Types.ObjectId();

const makeRequest = (headers = {}, overrides = {}) => ({
  user: { _id: selfUserId, role: 'Patient' },
  patient: { _id: selfPatientId },
  headers,
  originalUrl: '/api/family/context',
  method: 'GET',
  ...overrides,
});

const makeResponse = () => {
  const captured = { status: null, body: null };
  const res = {
    status(code) {
      captured.status = code;
      return this;
    },
    json(body) {
      captured.body = body;
      return this;
    },
  };
  return { res, captured };
};

const run = async (middleware, req) => {
  const { res, captured } = makeResponse();
  const outcome = { next: false, error: null };
  await middleware(req, res, (error) => {
    outcome.next = true;
    outcome.error = error || null;
  });
  return { ...captured, ...outcome };
};

// Settle the fire-and-forget denial audit before asserting on it.
const flush = () => new Promise((resolve) => setImmediate(resolve));

const auditMessages = [];
const originalAuditCreate = AuditLog.create;
// The middleware writes a single document; the service writes an array inside a
// transaction. The stub accepts both shapes.
AuditLog.create = async (documents) => {
  const rows = Array.isArray(documents) ? documents : [documents];
  auditMessages.push(...rows);
  return rows;
};

test('actingFor defaults to self when the header is absent', async () => {
  const req = makeRequest();
  const result = await run(actingFor, req);

  assert.equal(result.next, true);
  assert.equal(req.actingForSelf, true);
  assert.equal(req.actingLink, null);
  assert.equal(req.patient, req.actorPatient);
  assert.equal(req.profile, undefined, 'no req.profile alias may be introduced');
});

test('actingFor normalizes the caller\'s own id to self', async () => {
  const req = makeRequest({ 'x-acting-for': selfPatientId.toHexString() });
  const result = await run(actingFor, req);

  assert.equal(result.next, true);
  assert.equal(req.actingForSelf, true);
  assert.equal(req.actingLink, null);
});

test('actingFor rejects malformed headers instead of falling back to self', async () => {
  const cases = [
    '',
    'self',
    'abcdefghijkl', // 12 characters — a common ObjectId typo
    `${hex()},${hex()}`, // duplicated header folded by Express
    [hex()], // array-valued header
  ];

  for (const value of cases) {
    const req = makeRequest({ 'x-acting-for': value });
    const result = await run(actingFor, req);

    assert.equal(result.next, false, `header ${JSON.stringify(value)} must be rejected`);
    assert.equal(result.status, 400);
    assert.equal(result.body.code, 'INVALID_ACTING_FOR');
    assert.equal(req.actingForSelf, undefined);
  }
});

test('actingFor refuses guests and staff accounts', async () => {
  const noUser = await run(actingFor, makeRequest({}, { user: null, patient: null }));
  assert.equal(noUser.status, 403);
  assert.equal(noUser.body.code, 'FAMILY_CONTEXT_REQUIRED');

  const staff = await run(
    actingFor,
    makeRequest({}, { user: { _id: selfUserId, role: 'Doctor' } })
  );
  assert.equal(staff.status, 403);
  assert.equal(staff.body.code, 'FAMILY_CONTEXT_REQUIRED');
});

test('actingFor denies a valid profile with no owned link and audits the denial', async () => {
  const targetId = new mongoose.Types.ObjectId();
  const originalFindById = Patient.findById;
  const originalFindOne = FamilyLink.findOne;

  Patient.findById = () => ({ select: async () => ({ _id: targetId, user: null }) });
  FamilyLink.findOne = () => ({ select: async () => null });

  try {
    auditMessages.length = 0;
    const req = makeRequest({ 'x-acting-for': targetId.toHexString() });
    const originalPatient = req.patient;
    const result = await run(actingFor, req);
    await flush();

    assert.equal(result.next, false);
    assert.equal(result.status, 403);
    assert.equal(result.body.code, 'NO_FAMILY_PERMISSION');
    // The original context must never be replaced on a denied request.
    assert.equal(req.patient, originalPatient);
    assert.equal(req.actingForSelf, undefined);

    const denial = auditMessages.find((entry) => entry.action === 'FAMILY_ACCESS_DENIED');
    assert.ok(denial, 'a FAMILY_ACCESS_DENIED audit row is required');
    assert.equal(denial.performedBy, selfUserId);
    assert.equal(denial.targetPatient, targetId);
    assert.match(denial.details, /NO_FAMILY_PERMISSION/);
  } finally {
    Patient.findById = originalFindById;
    FamilyLink.findOne = originalFindOne;
  }
});

test('actingFor swaps the context for an owned active link', async () => {
  const targetId = new mongoose.Types.ObjectId();
  const originalFindById = Patient.findById;
  const originalFindOne = FamilyLink.findOne;

  Patient.findById = () => ({
    select: async () => ({ _id: targetId, user: null, name: 'Aarav' }),
  });
  FamilyLink.findOne = () => ({
    select: async () => ({
      relationship: 'child',
      permissions: { viewRecords: true, bookAppointments: false, manageProfile: false },
      patient: targetId,
    }),
  });

  try {
    const req = makeRequest({ 'x-acting-for': targetId.toHexString() });
    const result = await run(actingFor, req);

    assert.equal(result.next, true);
    assert.equal(req.actingForSelf, false);
    assert.equal(String(req.patient._id), String(targetId));
    assert.equal(String(req.actorPatient._id), String(selfPatientId));
    assert.equal(req.actingLink.relationship, 'child');
  } finally {
    Patient.findById = originalFindById;
    FamilyLink.findOne = originalFindOne;
  }
});

test('requirePermission enforces the link grant and always allows self', async () => {
  const denialReq = makeRequest();
  denialReq.actingForSelf = false;
  denialReq.actingLink = {
    permissions: { viewRecords: true, bookAppointments: false, manageProfile: false },
  };
  denialReq.patient = { _id: new mongoose.Types.ObjectId() };

  auditMessages.length = 0;
  const denied = await run(requirePermission('bookAppointments'), denialReq);
  await flush();
  assert.equal(denied.status, 403);
  assert.equal(denied.body.code, 'NO_FAMILY_PERMISSION');
  assert.ok(auditMessages.some((entry) => entry.action === 'FAMILY_ACCESS_DENIED'));

  const allowedReq = makeRequest();
  allowedReq.actingForSelf = false;
  allowedReq.actingLink = {
    permissions: { viewRecords: true, bookAppointments: true, manageProfile: false },
  };
  const allowed = await run(requirePermission('bookAppointments'), allowedReq);
  assert.equal(allowed.next, true);

  const selfReq = makeRequest();
  selfReq.actingForSelf = true;
  const self = await run(requirePermission('manageProfile'), selfReq);
  assert.equal(self.next, true, 'acting as self must never require a family grant');
});

test('actingForIfPatient only applies the family context to patients', async () => {
  const staffReq = makeRequest(
    { 'x-acting-for': 'not-an-id' },
    { user: { _id: selfUserId, role: 'Doctor' }, patient: null }
  );
  const staff = await run(actingForIfPatient, staffReq);
  assert.equal(staff.next, true, 'staff must fall through to role authorization');
  assert.equal(staffReq.actingForSelf, undefined);
  assert.equal(staffReq.patient, null);

  const patientReq = makeRequest({ 'x-acting-for': 'not-an-id' });
  const patient = await run(actingForIfPatient, patientReq);
  assert.equal(patient.next, false, 'a malformed patient header is still rejected');
  assert.equal(patient.status, 400);
});

test('requirePermissionIfPatient exempts staff but enforces patient grants', async () => {
  const staffReq = makeRequest(
    {},
    { user: { _id: selfUserId, role: 'Doctor' }, patient: null }
  );
  const staff = await run(requirePermissionIfPatient('viewRecords'), staffReq);
  assert.equal(staff.next, true);

  const patientReq = makeRequest();
  patientReq.actingForSelf = false;
  patientReq.actingLink = { permissions: { viewRecords: false } };
  patientReq.patient = { _id: new mongoose.Types.ObjectId() };
  auditMessages.length = 0;
  const patient = await run(requirePermissionIfPatient('viewRecords'), patientReq);
  await flush();
  assert.equal(patient.status, 403);
  assert.equal(patient.body.code, 'NO_FAMILY_PERMISSION');
});

test('isMinor is derived from date of birth at read time', () => {
  const id = new mongoose.Types.ObjectId();
  const yearsAgo = (years) => {
    const d = new Date();
    d.setFullYear(d.getFullYear() - years);
    // Shift one day back so the birthday has definitely passed.
    d.setDate(d.getDate() - 1);
    return d;
  };

  // A 17-year-old whose stored flag is stale(false) is still a minor.
  assert.equal(
    toPublicProfile({ _id: id, dateOfBirth: yearsAgo(17), isMinor: false }).isMinor,
    true
  );
  // An adult whose stored flag is stale(true) is no longer a minor.
  assert.equal(
    toPublicProfile({ _id: id, dateOfBirth: yearsAgo(30), isMinor: true }).isMinor,
    false
  );
  // No DOB: the stored flag is the only signal.
  assert.equal(
    toPublicProfile({ _id: id, dateOfBirth: null, isMinor: true }).isMinor,
    true
  );
});

test('describeActingContext reports the resolved relationship', () => {
  const selfContext = describeActingContext({
    actingForSelf: true,
    actingLink: null,
    patient: { _id: selfPatientId },
  });
  assert.equal(selfContext.relationship, 'self');
  assert.equal(selfContext.isSelf, true);
  assert.equal(selfContext.permissions.manageProfile, true);

  const memberContext = describeActingContext({
    actingForSelf: false,
    actingLink: { relationship: 'parent', permissions: { viewRecords: true } },
    patient: { _id: new mongoose.Types.ObjectId() },
  });
  assert.equal(memberContext.relationship, 'parent');
  assert.equal(memberContext.isSelf, false);
});

test('actingFor collapses 404/403 existence oracle on non-existent profile', async () => {
  const nonExistentId = new mongoose.Types.ObjectId();
  const originalFindById = Patient.findById;
  Patient.findById = () => ({ select: async () => null });

  try {
    auditMessages.length = 0;
    const req = makeRequest({ 'x-acting-for': nonExistentId.toHexString() });
    const result = await run(actingFor, req);
    await flush();

    assert.equal(result.next, false);
    assert.equal(result.status, 403);
    assert.equal(result.body.code, 'NO_FAMILY_PERMISSION');
  } finally {
    Patient.findById = originalFindById;
  }
});

// Restore the audit stub once the suite completes.
test.after(() => {
  AuditLog.create = originalAuditCreate;
});
