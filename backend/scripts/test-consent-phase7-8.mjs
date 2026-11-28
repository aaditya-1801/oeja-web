import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

import ConsentVersion, { CONSENT_TYPES } from '../models/ConsentVersion.js';
import Consent from '../models/Consent.js';
import AuditLog from '../models/AuditLog.js';
import { seedConsentVersions, DEFAULT_CONSENT_VERSIONS } from './seed-consent-versions.js';
import {
  consent,
  ConsentRequiredError,
  ConsentServiceError,
  recordConsent,
  withdrawConsent,
} from '../services/consent.service.js';
import { errorHandler } from '../middleware/error.middleware.js';
import { requirePermission } from '../middleware/family.middleware.js';
import {
  getConsentVersionHandler,
  recordConsentHandler,
  withdrawConsentHandler,
} from '../controllers/consent.controller.js';
import { analyzeFile } from '../controllers/aiAnalysis.controller.js';
import { requireScanConsent } from '../routes/aiAnalysis.routes.js';
import { safeSubscribe } from '../utils/eventBus.js';
import {
  registerConsentGateHandler,
  requestConsentFromGate,
} from '../../frontend/src/services/consentGateBridge.js';

// Provide dummy MinIO env vars before importing vault.controller.js so s3StorageAdapter
// initializes in unit tests without requiring a live MinIO instance.
process.env.MINIO_ENDPOINT = process.env.MINIO_ENDPOINT || 'http://127.0.0.1:9000';
process.env.MINIO_ACCESS_KEY = process.env.MINIO_ACCESS_KEY || 'test-access-key';
process.env.MINIO_SECRET_KEY = process.env.MINIO_SECRET_KEY || 'test-secret-key';
process.env.MINIO_BUCKET = process.env.MINIO_BUCKET || 'test-bucket';
const { createUploadUrl } = await import('../controllers/vault.controller.js');
import {
  registerAbhaConsentSubscriber,
  isAbhaSyncHalted,
  resetAbhaConsentSubscriberForTests,
} from '../subscribers/abhaConsent.subscriber.js';
import {
  registerResearchConsentSubscriber,
  isExcludedFromResearch,
  resetResearchConsentSubscriberForTests,
} from '../subscribers/researchConsent.subscriber.js';

/**
 * Phase 7 & 8 unit/integration tests (dependency-free, using node:test + stubbed Mongoose statics).
 * Run with: node --test backend/scripts/test-consent-phase7-8.mjs
 */

const createMockRes = () => {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
};

/* ── F1: Models & Idempotent Seed ───────────────────────────────────────────── */

test('F1: ConsentVersion & Consent schemas enforce enum and index invariants', () => {
  assert.deepEqual(CONSENT_TYPES, [
    'scan_review',
    'vault_keep',
    'abha_share',
    'research',
    'llm_chat',
  ]);

  const cvIdx = ConsentVersion.schema
    .indexes()
    .find(([keys]) => keys.type === 1 && keys.version === -1);
  assert.ok(cvIdx, 'ConsentVersion compound index must exist');
  assert.equal(cvIdx[1].unique, true);

  const cIdx = Consent.schema
    .indexes()
    .find(([keys]) => keys.patient === 1 && keys.type === 1 && keys.version === -1 && keys.at === -1);
  assert.ok(cIdx, 'Consent compound index with at: -1 must exist');
  assert.notEqual(cIdx[1].unique, true, 'Consent index must NOT be unique (append-only ledger)');

  const invalidConsent = new Consent({
    patient: new mongoose.Types.ObjectId(),
    type: 'not_a_valid_type',
    version: 1,
    granted: true,
    grantedBy: new mongoose.Types.ObjectId(),
    onBehalf: false,
    ip: '127.0.0.1',
  });
  const err = invalidConsent.validateSync();
  assert.ok(err?.errors?.type, 'Invalid consent type must fail Mongoose validation');
});

test('F1: seedConsentVersions is idempotent across repeated runs', async () => {
  const store = new Map();
  const origUpdateOne = ConsentVersion.updateOne;

  ConsentVersion.updateOne = async (filter, update) => {
    const key = `${filter.type}:${filter.version}`;
    if (store.has(key)) {
      return { upsertedCount: 0 };
    }
    store.set(key, update.$setOnInsert);
    return { upsertedCount: 1 };
  };

  try {
    const first = await seedConsentVersions();
    const second = await seedConsentVersions();
    assert.equal(first.inserted, DEFAULT_CONSENT_VERSIONS.length);
    assert.equal(first.existing, 0);
    assert.equal(second.inserted, 0);
    assert.equal(second.existing, DEFAULT_CONSENT_VERSIONS.length);
    assert.equal(store.size, 5);
  } finally {
    ConsentVersion.updateOne = origUpdateOne;
  }
});

/* ── F2: ConsentRequiredError, consent.require(), & 409 mapping ─────────────── */

test('F2: errorHandler maps ConsentRequiredError to 409 CONSENT_REQUIRED and leaves other errors unchanged', () => {
  const err = new ConsentRequiredError('scan_review', 2);
  const res = createMockRes();
  errorHandler(err, { method: 'POST', originalUrl: '/api/ai-analysis/analyze' }, res, () => {});
  assert.equal(res.statusCode, 409);
  assert.deepEqual(res.body, {
    code: 'CONSENT_REQUIRED',
    type: 'scan_review',
    version: 2,
    message: 'Consent required for scan_review (v2)',
  });

  const genericRes = createMockRes();
  errorHandler(new Error('boom'), { method: 'GET', originalUrl: '/api/other' }, genericRes, () => {});
  assert.equal(genericRes.statusCode, 500);
  assert.equal(genericRes.body.message, 'boom');
});

test('F2: consent.require enforces active version and rejects missing, withdrawn, or outdated consents', async () => {
  const patientId = new mongoose.Types.ObjectId();
  const origCvFindOne = ConsentVersion.findOne;
  const origCFindOne = Consent.findOne;

  let activeVersion = { type: 'scan_review', version: 1, isActive: true };
  let latestConsent = null;

  ConsentVersion.findOne = () => ({
    sort: () => ({ lean: async () => activeVersion }),
  });
  Consent.findOne = () => ({
    sort: () => ({ lean: async () => latestConsent }),
  });

  try {
    // 1. Missing consent -> 409
    await assert.rejects(
      () => consent.require(patientId, 'scan_review'),
      (e) => e instanceof ConsentRequiredError && e.version === 1
    );

    // 2. Active v1 consent -> passes
    latestConsent = { patient: patientId, type: 'scan_review', version: 1, granted: true, withdrawnAt: null };
    const ok = await consent.require(patientId, 'scan_review');
    assert.equal(ok.version, 1);

    // 3. Withdrawn consent -> 409
    latestConsent = { ...latestConsent, withdrawnAt: new Date() };
    await assert.rejects(
      () => consent.require(patientId, 'scan_review'),
      (e) => e instanceof ConsentRequiredError && e.version === 1
    );

    // 4. Bumped v2 active version invalidates v1 -> 409 with version: 2
    activeVersion = { type: 'scan_review', version: 2, isActive: true };
    latestConsent = null;
    await assert.rejects(
      () => consent.require(patientId, 'scan_review'),
      (e) => e instanceof ConsentRequiredError && e.version === 2
    );
  } finally {
    ConsentVersion.findOne = origCvFindOne;
    Consent.findOne = origCFindOne;
  }
});

test('F2: Vault upload-url and AI analyze forward ConsentRequiredError to errorHandler', async () => {
  const patientId = new mongoose.Types.ObjectId();
  const userId = new mongoose.Types.ObjectId();
  const origCvFindOne = ConsentVersion.findOne;
  const origCFindOne = Consent.findOne;

  ConsentVersion.findOne = () => ({
    sort: () => ({ lean: async () => ({ type: 'vault_keep', version: 1, isActive: true }) }),
  });
  Consent.findOne = () => ({
    sort: () => ({ lean: async () => null }),
  });

  try {
    let forwardedVaultErr = null;
    await createUploadUrl(
      { user: { _id: userId, role: 'Patient' }, patient: { _id: patientId }, body: { contentType: 'application/pdf' } },
      createMockRes(),
      (err) => { forwardedVaultErr = err; }
    );
    assert.ok(forwardedVaultErr instanceof ConsentRequiredError);
    assert.equal(forwardedVaultErr.type, 'vault_keep');

    let forwardedScanErr = null;
    await analyzeFile(
      {
        user: { _id: userId, role: 'Patient' },
        patient: { _id: patientId },
        file: { originalname: 'xray.png', mimetype: 'image/png', buffer: Buffer.from('x') },
      },
      createMockRes(),
      (err) => { forwardedScanErr = err; }
    );
    assert.ok(forwardedScanErr instanceof ConsentRequiredError);
    assert.equal(forwardedScanErr.type, 'scan_review');
  } finally {
    ConsentVersion.findOne = origCvFindOne;
    Consent.findOne = origCFindOne;
  }
});

/* ── F3: Consent Endpoints & Family Permissions ─────────────────────────────── */

test('F3: GET /versions validates type and returns bilingual text', async () => {
  const origCvFindOne = ConsentVersion.findOne;
  ConsentVersion.findOne = () => ({
    sort: () => ({ lean: async () => DEFAULT_CONSENT_VERSIONS[0] }),
  });

  try {
    let badErr = null;
    await getConsentVersionHandler({ query: { type: 'bad_type' } }, createMockRes(), (e) => { badErr = e; });
    assert.ok(badErr instanceof ConsentServiceError);
    assert.equal(badErr.statusCode, 400);

    const res = createMockRes();
    await getConsentVersionHandler({ query: { type: 'scan_review' } }, res, (e) => { throw e; });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.type, 'scan_review');
    assert.ok(res.body.textHi);
    assert.ok(res.body.guardianTextHi);
  } finally {
    ConsentVersion.findOne = origCvFindOne;
  }
});

test('F3: POST /consents rejects unknown fields, stale versions, and sets server-side onBehalf', async () => {
  const selfPatientId = new mongoose.Types.ObjectId();
  const childPatientId = new mongoose.Types.ObjectId();
  const userId = new mongoose.Types.ObjectId();

  const origCvFindOne = ConsentVersion.findOne;
  const origConsentCreate = Consent.create;
  const origAuditCreate = AuditLog.create;

  ConsentVersion.findOne = () => ({
    sort: () => ({ lean: async () => ({ type: 'scan_review', version: 2, isActive: true }) }),
  });
  Consent.create = async (doc) => ({ _id: new mongoose.Types.ObjectId(), ...doc });
  const audits = [];
  AuditLog.create = async (entry) => { audits.push(entry); return entry; };

  try {
    // Unknown field (e.g. client trying to spoof onBehalf) -> 400
    let unknownErr = null;
    await recordConsentHandler(
      {
        user: { _id: userId },
        patient: { _id: selfPatientId },
        actorPatient: { _id: selfPatientId },
        body: { type: 'scan_review', granted: true, onBehalf: true },
        ip: '127.0.0.1',
      },
      createMockRes(),
      (e) => { unknownErr = e; }
    );
    assert.equal(unknownErr.statusCode, 400);
    assert.equal(unknownErr.code, 'UNKNOWN_FIELDS');

    // Stale version -> 409
    let staleErr = null;
    await recordConsentHandler(
      {
        user: { _id: userId },
        patient: { _id: selfPatientId },
        actorPatient: { _id: selfPatientId },
        body: { type: 'scan_review', granted: true, version: 1 },
        ip: '127.0.0.1',
      },
      createMockRes(),
      (e) => { staleErr = e; }
    );
    assert.equal(staleErr.statusCode, 409);
    assert.equal(staleErr.code, 'CONSENT_VERSION_MISMATCH');

    // Guardian grant via X-Acting-For -> onBehalf: true
    const guardianRes = createMockRes();
    await recordConsentHandler(
      {
        user: { _id: userId },
        patient: { _id: childPatientId },
        actorPatient: { _id: selfPatientId },
        body: { type: 'scan_review', granted: true, version: 2 },
        ip: '127.0.0.1',
      },
      guardianRes,
      (e) => { throw e; }
    );
    assert.equal(guardianRes.statusCode, 201);
    assert.equal(guardianRes.body.consent.onBehalf, true);
    assert.equal(guardianRes.body.consent.patient, String(childPatientId));
    assert.equal(audits[0].action, 'CONSENT_GRANTED');
  } finally {
    ConsentVersion.findOne = origCvFindOne;
    Consent.create = origConsentCreate;
    AuditLog.create = origAuditCreate;
  }
});

test('F3: requirePermission("manageProfile") blocks view-only Linked Adult with 403', () => {
  const res = createMockRes();
  let nextCalled = false;
  requirePermission('manageProfile')(
    {
      actingForSelf: false,
      actingLink: { permissions: { viewRecords: true, manageProfile: false } },
      patient: { _id: new mongoose.Types.ObjectId() },
      originalUrl: '/api/consents',
      method: 'POST',
    },
    res,
    () => { nextCalled = true; }
  );
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 403);
  assert.equal(res.body.code, 'NO_FAMILY_PERMISSION');
});

/* ── F4 & F5: Withdrawal, EventBus Isolation, & Subscribers ─────────────────── */

test('F4 & F5: withdrawConsent sets withdrawnAt, emits consent.withdrawn, isolates errors, and triggers matching subscriber', async () => {
  const patientId = new mongoose.Types.ObjectId();
  const userId = new mongoose.Types.ObjectId();
  const origCFindOne = Consent.findOne;
  const origAuditCreate = AuditLog.create;

  resetAbhaConsentSubscriberForTests();
  resetResearchConsentSubscriberForTests();
  registerAbhaConsentSubscriber();
  registerResearchConsentSubscriber();

  // Attach a failing subscriber to verify error isolation does not crash Node.js or HTTP handler.
  const unsubFailing = safeSubscribe('consent.withdrawn', 'failing-test-sub', async () => {
    throw new Error('downstream simulated outage');
  });

  const activeDoc = {
    _id: new mongoose.Types.ObjectId(),
    patient: patientId,
    type: 'abha_share',
    version: 1,
    granted: true,
    grantedBy: userId,
    onBehalf: false,
    at: new Date('2026-01-01T00:00:00Z'),
    withdrawnAt: null,
    async save() {
      return this;
    },
  };

  Consent.findOne = () => ({ sort: async () => activeDoc });
  AuditLog.create = async (entry) => entry;

  try {
    const res = createMockRes();
    await withdrawConsentHandler(
      {
        params: { type: 'abha_share' },
        patient: { _id: patientId },
        user: { _id: userId },
        ip: '127.0.0.1',
      },
      res,
      (e) => { throw e; }
    );

    assert.equal(res.statusCode, 200);
    assert.ok(activeDoc.withdrawnAt instanceof Date);
    assert.equal(activeDoc.granted, true);

    // Allow async event listeners microtask tick to settle.
    await new Promise((r) => setTimeout(r, 10));

    assert.equal(isAbhaSyncHalted(patientId), true);
    assert.equal(isExcludedFromResearch(patientId), false);

    // Withdraw when no active consent exists -> 404 NO_ACTIVE_CONSENT
    Consent.findOne = () => ({ sort: async () => null });
    let notFoundErr = null;
    await withdrawConsent({ patientId, withdrawnByUserId: userId, type: 'abha_share' }).catch((e) => {
      notFoundErr = e;
    });
    assert.equal(notFoundErr.statusCode, 404);
    assert.equal(notFoundErr.code, 'NO_ACTIVE_CONSENT');
  } finally {
    unsubFailing();
    resetAbhaConsentSubscriberForTests();
    resetResearchConsentSubscriberForTests();
    Consent.findOne = origCFindOne;
    AuditLog.create = origAuditCreate;
  }
});

/* ── Audit Patch Verification: HIGH-1, MEDIUM-1, MEDIUM-3 ───────────────────── */

test('HIGH-1: requireScanConsent blocks unconsented upload BEFORE Multer buffers file', async () => {
  const patientId = new mongoose.Types.ObjectId();
  const origCvFindOne = ConsentVersion.findOne;
  const origCFindOne = Consent.findOne;

  ConsentVersion.findOne = () => ({
    sort: () => ({ lean: async () => ({ type: 'scan_review', version: 1, isActive: true }) }),
  });
  Consent.findOne = () => ({
    sort: () => ({ lean: async () => null }),
  });

  try {
    let forwardedErr = null;
    await requireScanConsent(
      { patient: { _id: patientId } },
      createMockRes(),
      (err) => { forwardedErr = err; }
    );
    assert.ok(forwardedErr instanceof ConsentRequiredError);
    assert.equal(forwardedErr.type, 'scan_review');

    // Also verify missing req.patient returns 404 directly
    const res404 = createMockRes();
    await requireScanConsent({}, res404, () => {});
    assert.equal(res404.statusCode, 404);
  } finally {
    ConsentVersion.findOne = origCvFindOne;
    Consent.findOne = origCFindOne;
  }
});

test('MEDIUM-1: consentGateBridge serializes concurrent 409 prompts for distinct consent types', async () => {
  const seen = [];
  const unregister = registerConsentGateHandler(async ({ type }) => {
    seen.push(`start:${type}`);
    await new Promise((r) => setTimeout(r, 15));
    seen.push(`end:${type}`);
    // Approve scan_review, decline vault_keep to prove results never cross-contaminate
    return type === 'scan_review';
  });

  try {
    const [res1, res2] = await Promise.all([
      requestConsentFromGate({ type: 'scan_review', version: 1, isActingFor: false }),
      requestConsentFromGate({ type: 'vault_keep', version: 1, isActingFor: false }),
    ]);

    assert.equal(res1, true);
    assert.equal(res2, false);
    // Strict sequential ordering: second prompt starts only after first ends
    assert.deepEqual(seen, [
      'start:scan_review',
      'end:scan_review',
      'start:vault_keep',
      'end:vault_keep',
    ]);
  } finally {
    unregister();
  }
});

test('MEDIUM-3: real MongoDB ConsentVersion E11000 and Consent append-only ledger (when MONGO_URI reachable)', async (t) => {
  const mongoUri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/oeja_test_consent';
  try {
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 2000 });
  } catch {
    t.skip('Local MongoDB not reachable; skipping live DB index test');
    return;
  }

  const testPatientId = new mongoose.Types.ObjectId();
  const testUserId = new mongoose.Types.ObjectId();
  const testVersion = 9999;

  try {
    await ConsentVersion.syncIndexes();
    await Consent.syncIndexes();

    // Clean any leftover test docs
    await ConsentVersion.deleteMany({ type: 'scan_review', version: testVersion });
    await Consent.deleteMany({ patient: testPatientId });

    // 1. ConsentVersion enforces unique (type, version)
    await ConsentVersion.create({
      type: 'scan_review',
      version: testVersion,
      textEn: 'test en',
      textHi: 'test hi',
      guardianTextEn: 'test guardian en',
      guardianTextHi: 'test guardian hi',
      isActive: true,
    });

    await assert.rejects(
      () =>
        ConsentVersion.create({
          type: 'scan_review',
          version: testVersion,
          textEn: 'dup en',
          textHi: 'dup hi',
          guardianTextEn: 'dup g en',
          guardianTextHi: 'dup g hi',
          isActive: true,
        }),
      (err) => err?.code === 11000
    );

    // 2. Consent allows multiple append-only docs for same (patient, type, version)
    const first = await Consent.create({
      patient: testPatientId,
      type: 'scan_review',
      version: testVersion,
      granted: true,
      grantedBy: testUserId,
      onBehalf: false,
      at: new Date('2026-01-01T00:00:00Z'),
      ip: '127.0.0.1',
      withdrawnAt: new Date('2026-01-02T00:00:00Z'),
    });
    const second = await Consent.create({
      patient: testPatientId,
      type: 'scan_review',
      version: testVersion,
      granted: true,
      grantedBy: testUserId,
      onBehalf: false,
      at: new Date('2026-01-03T00:00:00Z'),
      ip: '127.0.0.1',
      withdrawnAt: null,
    });
    assert.notEqual(String(first._id), String(second._id));

    // 3. consent.require() resolves the latest active receipt
    const active = await consent.require(testPatientId, 'scan_review');
    assert.equal(String(active._id), String(second._id));
  } finally {
    await ConsentVersion.deleteMany({ type: 'scan_review', version: testVersion });
    await Consent.deleteMany({ patient: testPatientId });
    await mongoose.disconnect();
  }
});
