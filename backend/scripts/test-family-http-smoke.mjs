import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

/**
 * End-to-end HTTP smoke test for Phase 5/6 + the S1 acting-context wiring.
 *
 * What it does
 *  1. Starts a disposable single-node MongoDB replica set (transactions need one).
 *  2. Seeds an owner, a managed child, a linked adult, a claimer and a doctor.
 *  3. Boots the real `server.js` against that database.
 *  4. Exercises `/api/family/*`, plus the acting-context paths in
 *     `/api/appointments/*` and `/api/medical-records/*`.
 *  5. Asserts the audit trail, the partial indexes and the enumeration guards.
 *
 * Usage (normal host):
 *   node backend/scripts/test-family-http-smoke.mjs
 *
 * Usage on this AVX-less development CPU (index builds crash mongod 8):
 *   SMOKE_SKIP_INDEXES=1 SMOKE_FAKE_OTP=1 node backend/scripts/test-family-http-smoke.mjs
 *
 * Point it at an existing replica set instead of spawning mongod:
 *   SMOKE_MONGO_URI="mongodb://host/db?replicaSet=..." node backend/scripts/test-family-http-smoke.mjs
 *
 * Keep the seeded API alive for manual requests. It prints owner/claimer/doctor
 * tokens plus the seeded ids, then waits for Ctrl+C before cleaning up:
 *   SMOKE_SERVE=1 SMOKE_SKIP_INDEXES=1 node backend/scripts/test-family-http-smoke.mjs
 *
 * `SMOKE_FAKE_OTP` defaults to "1" (in-memory OTP stub) so no Redis is needed;
 * set `SMOKE_FAKE_OTP=0` to use the configured Redis and its real rate limits.
 * `SMOKE_SKIP_INDEXES=0` (the default) lets the app build real indexes.
 */

const SELF = fileURLToPath(import.meta.url);
const BACKEND = path.dirname(path.dirname(SELF)); // backend/
const REPO = path.dirname(BACKEND);

const API_PORT = Number(process.env.SMOKE_API_PORT || 5055);
const MONGO_PORT = Number(process.env.SMOKE_MONGO_PORT || 27019);
const DB_NAME = process.env.SMOKE_DB_NAME || 'oeja_family_smoke';
const SECRET = process.env.SMOKE_JWT_SECRET || 'smoke-access-secret';
const MONGO_BIN =
  process.env.SMOKE_MONGO_BIN || path.join(REPO, '.local', 'auth', 'mongodb', 'mongod.exe');
const TMP = path.join(
  process.env.TEMP || process.env.TMP || path.join(REPO, '.local', 'tmp'),
  'opencode',
  'family-http-smoke'
);

const SKIP_INDEXES = process.env.SMOKE_SKIP_INDEXES === '1';
const FAKE_OTP = process.env.SMOKE_FAKE_OTP !== '0';
const SERVE = process.env.SMOKE_SERVE === '1';
const EXTERNAL_URI = process.env.SMOKE_MONGO_URI || '';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/* ── Server mode ──────────────────────────────────────────────────────────── */

/**
 * When spawned with `--server`, this file becomes the API process. It applies
 * the two diagnostic shims (skip index builds, fake OTP) *before* importing
 * `server.js`, then lets the real application boot unchanged.
 */
if (process.argv.includes('--server')) {
  const mongoose = (await import('mongoose')).default;

  // Mongoose must never build indexes in the background either; index builds are
  // the exact AVX instruction path that crashes this CPU.
  mongoose.set('autoIndex', false);

  if (SKIP_INDEXES) {
    // Explicit `createIndexes()` calls (auth startup) are the other index path.
    mongoose.Model.createIndexes = async function createIndexesSkipped() {
      return [];
    };
    // Patch the concrete models as well, in case Mongoose has bound the static.
    for (const specifier of [
      '../models/User.js',
      '../models/Patient.js',
      '../models/FamilyLink.js',
      '../models/AuditLog.js',
      '../src/modules/auth/models.js',
    ]) {
      const mod = await import(specifier);
      for (const value of Object.values(mod)) {
        if (value && typeof value.createIndexes === 'function') {
          value.createIndexes = async () => [];
        }
      }
    }
  }

  if (FAKE_OTP) {
    // The claim/invite flow only needs a code store. This in-memory double lets
    // the HTTP test run without Redis; the OTP store itself is unit-tested.
    const { OtpStore } = await import('../src/modules/auth/otp.store.js');
    const codes = new Map();
    OtpStore.prototype.send = async function fakeSend(phone) {
      codes.set(String(phone), '123456');
    };
    OtpStore.prototype.verifyNonConsuming = async function fakeVerify(phone, otp) {
      if (codes.get(String(phone)) !== String(otp)) {
        const error = new Error('OTP expired or invalid');
        error.name = 'AuthError';
        error.status = 400;
        error.code = 'OTP_INVALID';
        throw error;
      }
    };
    OtpStore.prototype.consume = async function fakeConsume(phone) {
      codes.delete(String(phone));
    };
  }

  await import('../server.js');
} else {
  await main();
}

/* ── Orchestration ────────────────────────────────────────────────────────── */

async function main() {
  const require = createRequire(path.join(BACKEND, 'package.json'));
  const mongoose = require('mongoose');
  const jwt = require('jsonwebtoken');

  // Index builds are unsafe on this CPU, so the seeder must not trigger them.
  mongoose.set('autoIndex', false);

  const results = [];
  const check = (name, condition, detail = '') => {
    results.push({ name, ok: Boolean(condition), detail });
    console.log(`${condition ? 'PASS' : 'FAIL'}  ${name}${condition ? '' : `  -> ${detail}`}`);
  };

  let mongod = null;
  let server = null;
  let serverLog = '';
  let mongodLog = '';

  const waitForPort = async (port, timeoutMs) => {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const ok = await new Promise((resolve) => {
        const socket = net.createConnection({ host: '127.0.0.1', port }, () => {
          socket.end();
          resolve(true);
        });
        socket.on('error', () => resolve(false));
        socket.setTimeout(400, () => {
          socket.destroy();
          resolve(false);
        });
      });
      if (ok) return true;
      await sleep(300);
    }
    return false;
  };

  const mongoUri = () =>
    EXTERNAL_URI ||
    `mongodb://127.0.0.1:${MONGO_PORT}/${DB_NAME}?replicaSet=oeja-smoke`;
  const adminUri = () =>
    EXTERNAL_URI || `mongodb://127.0.0.1:${MONGO_PORT}/admin?directConnection=true`;

  const kill = (child) => {
    if (!child || child.exitCode !== null || child.killed) return;
    spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  };

  // Serve mode parks here until the reviewer presses Ctrl+C, then falls through
  // to the `finally` block that stops the server, mongod and temp data.
  const waitForStop = () =>
    new Promise((resolve) => {
      process.once('SIGINT', resolve);
      process.once('SIGTERM', resolve);
    });

  try {
    /* 1. Database ---------------------------------------------------------- */
    if (EXTERNAL_URI) {
      console.log('Using externally supplied SMOKE_MONGO_URI (must be a replica set).');
    } else {
      fs.rmSync(TMP, { recursive: true, force: true });
      fs.mkdirSync(path.join(TMP, 'mongo'), { recursive: true });

      mongod = spawn(
        MONGO_BIN,
        [
          '--bind_ip', '127.0.0.1',
          '--port', String(MONGO_PORT),
          '--replSet', 'oeja-smoke',
          '--dbpath', path.join(TMP, 'mongo'),
          '--wiredTigerCacheSizeGB', '0.25',
          '--wiredTigerJournalCompressor', 'none',
          '--wiredTigerCollectionBlockCompressor', 'none',
        ],
        { stdio: ['ignore', 'pipe', 'pipe'] }
      );
      mongod.stdout.on('data', (data) => { mongodLog += data; });
      mongod.stderr.on('data', (data) => { mongodLog += data; });

      if (!(await waitForPort(MONGO_PORT, 30000))) {
        throw new Error(`mongod did not start\n${mongodLog.slice(-2000)}`);
      }

      await mongoose.connect(adminUri(), { serverSelectionTimeoutMS: 15000 });
      const admin = mongoose.connection.db.admin();
      try {
        await admin.command({
          replSetInitiate: {
            _id: 'oeja-smoke',
            members: [{ _id: 0, host: `127.0.0.1:${MONGO_PORT}` }],
          },
        });
      } catch (error) {
        if (error.code !== 94) throw error; // already initialized
      }
      let primary = false;
      for (let attempt = 0; attempt < 60; attempt += 1) {
        if ((await admin.command({ hello: 1 })).isWritablePrimary) {
          primary = true;
          break;
        }
        await sleep(500);
      }
      await mongoose.disconnect();
      if (!primary) throw new Error('replica set did not elect a primary');
      check('throwaway replica set is primary', true);
    }

    /* 2. Seed -------------------------------------------------------------- */
    await mongoose.connect(mongoUri(), { serverSelectionTimeoutMS: 15000 });

    const User = (await import('../models/User.js')).default;
    const Patient = (await import('../models/Patient.js')).default;
    const FamilyLink = (await import('../models/FamilyLink.js')).default;
    const Doctor = (await import('../models/Doctor.js')).default;
    const Appointment = (await import('../models/Appointment.js')).default;
    const MedicalRecordAccess = (await import('../models/MedicalRecordAccess.js')).default;
    const AuditLog = (await import('../models/AuditLog.js')).default;

    await mongoose.connection.db.dropDatabase();

    const ownerUser = await User.create({
      role: 'Patient',
      authMethod: 'phone',
      phone: '+919000000001',
      firstName: 'Smoke',
      lastName: 'Owner',
    });
    const owner = await Patient.create({
      user: ownerUser._id,
      oejaId: '1234567890',
      name: 'Smoke Owner',
      dateOfBirth: new Date('1990-01-01'),
    });

    const child = await Patient.create({
      user: null,
      managedBy: ownerUser._id,
      oejaId: '1234567891',
      name: 'Aarav',
      dateOfBirth: new Date('2016-05-01'),
      isMinor: true,
    });
    const childLink = await FamilyLink.create({
      ownerUser: ownerUser._id,
      patient: child._id,
      relationship: 'child',
      status: 'active',
      permissions: { viewRecords: true, bookAppointments: true, manageProfile: true },
      createdBy: ownerUser._id,
    });

    const adultUser = await User.create({
      role: 'Patient',
      authMethod: 'phone',
      phone: '+919000000003',
      firstName: 'Adult',
      lastName: 'Member',
    });
    const adult = await Patient.create({
      user: adultUser._id,
      oejaId: '1234567892',
      name: 'Adult Member',
    });
    const adultLink = await FamilyLink.create({
      ownerUser: ownerUser._id,
      patient: adult._id,
      relationship: 'parent',
      status: 'active',
      permissions: { viewRecords: true, bookAppointments: false, manageProfile: false },
      createdBy: ownerUser._id,
    });

    // A still-unclaimed invitation, used to prove D4 (revoke → 409) and the
    // cancellation path. Seeded now because the parent disconnects before boot.
    const invited = await FamilyLink.create({
      ownerUser: ownerUser._id,
      patient: null,
      relationship: 'sibling',
      status: 'invited',
      invitedPhone: '+919000000009',
      invitedAt: new Date(),
    });

    const claimerUser = await User.create({
      role: 'Patient',
      authMethod: 'phone',
      phone: '+919000000002',
      firstName: 'Claimer',
      lastName: 'Person',
    });
    const claimer = await Patient.create({
      user: claimerUser._id,
      oejaId: '1234567893',
      name: 'Claimer Person',
    });

    const doctorUser = await User.create({
      role: 'Doctor',
      authMethod: 'password',
      email: 'smoke.doctor@example.com',
      password: 'smoke-password-123',
      phone: '+919000000004',
      firstName: 'Smoke',
      lastName: 'Doctor',
      status: 'Approved',
    });
    const doctor = await Doctor.create({
      user: doctorUser._id,
      specialization: 'General Physician',
      medicalRegistrationNumber: 'SMOKE-REG-001',
      clinicName: 'Smoke Clinic',
      clinicAddress: '1 Test Street',
      experienceYears: 5,
      consultationFee: 500,
    });

    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(0, 0, 0, 0);

    await Appointment.create({
      patient: child._id,
      doctor: doctor._id,
      date: tomorrow,
      timeSlot: '10:00',
      testName: 'Consultation',
      status: 'Scheduled',
    });
    await MedicalRecordAccess.create({
      doctor: doctor._id,
      patient: child._id,
      status: 'Pending',
    });

    const token = jwt.sign({ role: 'Patient', mfa: false }, SECRET, {
      subject: String(ownerUser._id),
      algorithm: 'HS256',
      expiresIn: '15m',
      issuer: 'oeja-auth',
      audience: 'oeja-api',
    });

    // Extra tokens for manual probing in serve mode. They are signed with the
    // throwaway test secret above and only ever validate against this ephemeral
    // database, so printing them to the console is safe.
    const mintToken = (role, userId) =>
      jwt.sign({ role, mfa: false }, SECRET, {
        subject: String(userId),
        algorithm: 'HS256',
        expiresIn: '15m',
        issuer: 'oeja-auth',
        audience: 'oeja-api',
      });
    const claimerToken = mintToken('Patient', claimerUser._id);
    const doctorToken = mintToken('Doctor', doctorUser._id);

    await mongoose.disconnect();
    check('seed owner, child, adult, claimer and doctor', true);

    /* 3. Boot the API ------------------------------------------------------ */
    server = spawn(process.execPath, [SELF, '--server'], {
      cwd: BACKEND,
      env: {
        ...process.env,
        MONGO_URI: mongoUri(),
        REDIS_URL: process.env.SMOKE_REDIS_URL || 'redis://127.0.0.1:6399',
        JWT_ACCESS_SECRET: SECRET,
        JWT_SECRET: 'smoke-legacy-secret',
        OTP_SECRET: 'smoke-otp-secret',
        NODE_ENV: 'development',
        APP_ENV: 'development',
        PORT: String(API_PORT),
        SMS_DRIVER: 'console',
        MINIO_ENDPOINT: 'http://127.0.0.1:9000',
        MINIO_BUCKET: 'smoke',
        MINIO_ACCESS_KEY: 'smoke',
        MINIO_SECRET_KEY: 'smoke',
        SMOKE_SKIP_INDEXES: SKIP_INDEXES ? '1' : '0',
        SMOKE_FAKE_OTP: FAKE_OTP ? '1' : '0',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    server.stdout.on('data', (data) => { serverLog += data; });
    server.stderr.on('data', (data) => { serverLog += data; });

    if (!(await waitForPort(API_PORT, 90000))) {
      throw new Error(`API did not start\n${serverLog.slice(-4000)}`);
    }
    check('API boots against the replica set', true);

    /* 3b. Serve mode: hand the running API to the reviewer ------------------ */
    if (SERVE) {
      console.log('\n=== SMOKE SERVE MODE ===');
      console.log('Seeded API is live. Press Ctrl+C to stop the server and clean up.');
      console.log(`API        http://127.0.0.1:${API_PORT}/api`);
      console.log(`owner      ${token}`);
      console.log(`claimer    ${claimerToken}`);
      console.log(`doctor     ${doctorToken}`);
      console.log(`owner=${owner._id} child=${child._id} adult=${adult._id}`);
      console.log(`childLink=${childLink._id} adultLink=${adultLink._id} invited=${invited._id}`);
      console.log('Example:');
      console.log(
        `  curl -H "Authorization: Bearer ${token}" -H "X-Acting-For: ${child._id}" ` +
          `http://127.0.0.1:${API_PORT}/api/family/context`
      );
      // `curl` is an alias for Invoke-WebRequest in Windows PowerShell 5.1.
      console.log('  (PowerShell 5 users: call curl.exe explicitly, or use Invoke-RestMethod)');
      await waitForStop();
      return;
    }

    /* 4. HTTP helpers ------------------------------------------------------ */
    const api = async (method, route, { actingFor, body } = {}) => {
      const headers = { Authorization: `Bearer ${token}` };
      if (actingFor !== undefined) headers['X-Acting-For'] = actingFor;
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      const response = await fetch(`http://127.0.0.1:${API_PORT}${route}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const text = await response.text();
      let json = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = { raw: text };
      }
      return { status: response.status, body: json };
    };

    const anonymous = async (route, body) => {
      const response = await fetch(`http://127.0.0.1:${API_PORT}${route}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const text = await response.text();
      let json = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = { raw: text };
      }
      return { status: response.status, body: json };
    };

    /* 5. Auth + header validation ----------------------------------------- */
    const noToken = await fetch(`http://127.0.0.1:${API_PORT}/api/family/members`);
    check('family routes require a token', noToken.status === 401, `status ${noToken.status}`);

    const badHeader = await api('GET', '/api/family/context', { actingFor: 'self' });
    check(
      'malformed X-Acting-For is a 400',
      badHeader.status === 400 && badHeader.body?.code === 'FAMILY_CONTEXT_INVALID',
      JSON.stringify(badHeader.body)
    );

    /* 6. Context switching ------------------------------------------------- */
    const context = await api('GET', '/api/family/context', { actingFor: String(child._id) });
    check(
      'context switches to the managed child',
      context.status === 200 &&
        context.body?.data?.isSelf === false &&
        context.body?.data?.relationship === 'child',
      JSON.stringify(context.body)
    );

    const profile = await api('GET', '/api/family/profile', { actingFor: String(child._id) });
    check(
      'acting profile returns the dependent',
      profile.status === 200 && profile.body?.data?.name === 'Aarav',
      JSON.stringify(profile.body)
    );

    /* 7. Managed profile lifecycle ---------------------------------------- */
    const created = await api('POST', '/api/family/members', {
      body: { name: 'Meera', relationship: 'child', dateOfBirth: '2018-03-01' },
    });
    const createdId = created.body?.data?.profile?._id;
    check(
      'managed profile is created in a transaction',
      created.status === 201 && Boolean(createdId) && created.body?.data?.profile?.isMinor === true,
      JSON.stringify(created.body)
    );

    const updated = await api('PUT', `/api/family/members/${createdId}`, {
      body: { name: 'Meera S' },
    });
    check(
      'owner can update a managed profile',
      updated.status === 200 && updated.body?.data?.profile?.name === 'Meera S',
      JSON.stringify(updated.body)
    );

    /* 8. D5 guard ---------------------------------------------------------- */
    const adultEdit = await api('PUT', `/api/family/members/${adult._id}`, {
      body: { name: 'Hijacked' },
    });
    check(
      'owner cannot edit a linked adult (D5)',
      adultEdit.status === 403 && adultEdit.body?.code === 'FAMILY_OWNER_CANNOT_EDIT_ADULT',
      JSON.stringify(adultEdit.body)
    );

    /* 9. S1: appointments follow the acting profile ------------------------ */
    const childAppointments = await api('GET', '/api/appointments/my-appointments', {
      actingFor: String(child._id),
    });
    check(
      'appointments are scoped to the acting child (S1)',
      childAppointments.status === 200 && childAppointments.body?.length === 1,
      JSON.stringify(childAppointments.body)
    );

    const selfAppointments = await api('GET', '/api/appointments/my-appointments');
    check(
      'self appointments stay separate from the child',
      selfAppointments.status === 200 && selfAppointments.body?.length === 0,
      JSON.stringify(selfAppointments.body)
    );

    const deniedBooking = await api('POST', '/api/appointments', {
      actingFor: String(adult._id),
      body: { doctorId: String(doctor._id), date: tomorrow.toISOString(), timeSlot: '11:00' },
    });
    check(
      'booking without the link grant is a 403',
      deniedBooking.status === 403 && deniedBooking.body?.code === 'FAMILY_PERMISSION_DENIED',
      JSON.stringify(deniedBooking.body)
    );

    const granted = await api('PATCH', `/api/family/links/${adultLink._id}`, {
      body: { bookAppointments: true },
    });
    check(
      'permissions are merged on the link',
      granted.status === 200 &&
        granted.body?.data?.permissions?.bookAppointments === true &&
        granted.body.data.permissions.viewRecords === true,
      JSON.stringify(granted.body)
    );

    const booked = await api('POST', '/api/appointments', {
      actingFor: String(adult._id),
      body: { doctorId: String(doctor._id), date: tomorrow.toISOString(), timeSlot: '11:00' },
    });
    check(
      'granted adult can book after the permission update',
      booked.status === 201 && String(booked.body?.patient) === String(adult._id),
      JSON.stringify(booked.body)
    );

    /* 10. S1: medical records follow the acting profile -------------------- */
    const accessRequests = await api('GET', '/api/medical-records/access-requests', {
      actingFor: String(child._id),
    });
    check(
      'access requests are scoped to the acting child (S1)',
      accessRequests.status === 200 && accessRequests.body?.length === 1,
      JSON.stringify(accessRequests.body)
    );

    const childRecords = await api('GET', `/api/medical-records/patient/${child._id}`, {
      actingFor: String(child._id),
    });
    check(
      'records endpoint accepts the acting profile id',
      childRecords.status === 200 && Array.isArray(childRecords.body),
      JSON.stringify(childRecords.body)
    );

    const foreignRecords = await api('GET', `/api/medical-records/patient/${owner._id}`, {
      actingFor: String(child._id),
    });
    check(
      'records endpoint rejects another profile id',
      foreignRecords.status === 403,
      JSON.stringify(foreignRecords.body)
    );

    /* 11. D4 + cancellation ------------------------------------------------ */
    const unclaimedRevoke = await api('DELETE', `/api/family/links/${invited._id}`);
    check(
      'revoking an unclaimed invite is a 409 (D4)',
      unclaimedRevoke.status === 409 && unclaimedRevoke.body?.code === 'FAMILY_INVITE_UNCLAIMED',
      JSON.stringify(unclaimedRevoke.body)
    );

    const cancelled = await api('DELETE', `/api/family/invites/${invited._id}`);
    check(
      'cancelling a pending invite succeeds',
      cancelled.status === 200 && cancelled.body?.data?.status === 'revoked',
      JSON.stringify(cancelled.body)
    );

    /* 12. Invite + claim --------------------------------------------------- */
    const invite = await api('POST', '/api/family/invites', {
      body: { phone: '+919000000002', relationship: 'sibling' },
    });
    check(
      'invite response does not reveal account existence (D2)',
      invite.status === 202 &&
        JSON.stringify(Object.keys(invite.body?.data || {}).sort()) === '["linkId","status"]',
      JSON.stringify(invite.body)
    );

    const claimOtp = await anonymous('/api/family/claims/otp', { phone: '+919000000002' });
    check(
      'claim OTP request is enumeration-safe and accepted',
      claimOtp.status === 202 && /If this invitation is valid/.test(claimOtp.body?.message || ''),
      JSON.stringify(claimOtp.body)
    );

    const claim = await anonymous('/api/family/claims/verify', {
      phone: '+919000000002',
      otp: '123456',
    });
    check(
      'claim verifies and activates the link',
      claim.status === 200 && claim.body?.data?.status === 'active',
      JSON.stringify(claim.body)
    );

    /* 13. Revocation ------------------------------------------------------- */
    const revoked = await api('DELETE', `/api/family/links/${childLink._id}`);
    check('accepted link can be revoked', revoked.status === 200, JSON.stringify(revoked.body));

    const afterRevoke = await api('GET', '/api/family/context', { actingFor: String(child._id) });
    check(
      'revoked context is denied immediately',
      afterRevoke.status === 403 && afterRevoke.body?.code === 'FAMILY_PERMISSION_DENIED',
      JSON.stringify(afterRevoke.body)
    );

    /* 14. Audit + indexes -------------------------------------------------- */
    await sleep(500); // let fire-and-forget denial audits land
    await mongoose.connect(mongoUri(), { serverSelectionTimeoutMS: 15000 });

    const actions = await AuditLog.distinct('action');
    const expected = [
      'FAMILY_MEMBER_CREATED',
      'FAMILY_MEMBER_UPDATED',
      'FAMILY_PERMISSIONS_UPDATED',
      'FAMILY_LINK_REVOKED',
      'FAMILY_INVITE_SENT',
      'FAMILY_PROFILE_CLAIMED',
      'FAMILY_ACCESS_DENIED',
    ];
    check(
      'every state-changing action is audited',
      expected.every((action) => actions.includes(action)),
      actions.join(',')
    );
    check(
      'audit details contain no phone numbers',
      !JSON.stringify(await AuditLog.find().lean()).includes('+9190000000'),
      'PII found in audit rows'
    );

    if (SKIP_INDEXES) {
      console.log('SKIP  index assertions (SMOKE_SKIP_INDEXES=1 on this AVX-less CPU)');
    } else {
      const patientIndexes = await Patient.collection.indexes();
      const userIndex = patientIndexes.find((index) => index.name === 'user_1');
      check(
        'patient user index is partial on objectId',
        userIndex?.unique === true &&
          userIndex?.partialFilterExpression?.user?.$type === 'objectId',
        JSON.stringify(userIndex)
      );

      const linkIndexes = await FamilyLink.collection.indexes();
      check(
        'family link owner/profile index is unique',
        linkIndexes.some(
          (index) =>
            index.key.ownerUser === 1 && index.key.patient === 1 && index.unique === true
        ),
        JSON.stringify(linkIndexes.map((index) => index.name))
      );
    }

    await mongoose.disconnect();
  } catch (error) {
    console.error(`\nSMOKE ERROR: ${error.message}`);
    if (mongodLog) console.error(`\n--- mongod log (tail) ---\n${mongodLog.slice(-2000)}`);
    if (serverLog) console.error(`\n--- server log (tail) ---\n${serverLog.slice(-3000)}`);
    results.push({ name: 'smoke run completed', ok: false, detail: error.message });
  } finally {
    kill(server);
    kill(mongod);
    await sleep(1200);
    try {
      fs.rmSync(TMP, { recursive: true, force: true });
    } catch {
      /* best effort */
    }
    try {
      await mongoose.disconnect();
    } catch {
      /* already closed */
    }

    if (results.length) {
      const failed = results.filter((result) => !result.ok);
      console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
      if (failed.length) process.exitCode = 1;
    }
  }
}
