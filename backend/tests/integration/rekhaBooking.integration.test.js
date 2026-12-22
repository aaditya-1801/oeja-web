import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import express from 'express';
import jwt from 'jsonwebtoken';
import { signAccess } from '../../src/modules/auth/crypto.js';
import { createServer } from 'node:http';
import { spawnSync } from 'node:child_process';
import Hospital from '../../models/Hospital.js';
import Patient from '../../models/Patient.js';
import User from '../../models/User.js';
import PatientFamilyAccess from '../../models/PatientFamilyAccess.js';
import RekhaBooking from '../../models/RekhaBooking.js';
import RekhaSlotInventory from '../../models/RekhaSlotInventory.js';
import RekhaAdminAuditEvent from '../../models/RekhaAdminAuditEvent.js';
import Helper from '../../models/Helper.js';
import VisitStep from '../../models/VisitStep.js';
import PricingConfig from '../../models/PricingConfig.js';
import PricingAuditEvent from '../../models/PricingAuditEvent.js';
import RekhaPayment from '../../models/RekhaPayment.js';
import WebhookEvent from '../../models/WebhookEvent.js';
import LedgerJournal from '../../models/LedgerJournal.js';
import LedgerEntry from '../../models/LedgerEntry.js';
import RefundOperation from '../../models/RefundOperation.js';
import RefundAuditEvent from '../../models/RefundAuditEvent.js';
import { makeSlotKeys, reserveSlotKeys, releaseSlotKeys } from '../../services/rekhaSlot.service.js';
import { processRekhaBookingRecovery } from '../../services/rekhaBookingExpiry.service.js';
import { makeHospitalAuditOutboxEvent, relayHospitalAuditOutbox } from '../../services/rekhaAdminAuditOutbox.service.js';
import { updateHospital } from '../../controllers/hospital.controller.js';
import { getAuthorizedPatientIds } from '../../services/patientFamilyAccess.service.js';
import { assertRekhaIndexesReady, resetRekhaIndexReadinessCache } from '../../services/rekhaDatabaseReadiness.service.js';
import rekhaRoutes from '../../routes/rekha.routes.js';
import { SHARED_CAPACITY_DEPARTMENT_KEY } from '../../constants/rekha.js';
import { migrateRekhaPaymentFoundation } from '../../scripts/migrate-rekha-payment-foundation.js';
import { assertPaymentInfrastructureReady, getMissingPaymentIndexes, resetPaymentReadinessCache, REQUIRED_PAYMENT_INDEXES } from '../../services/paymentDatabaseReadiness.service.js';
import { isBookingPaymentEligible } from '../../services/rekhaPricing.service.js';
import rekhaPricingAdminRoutes from '../../routes/rekhaPricing.routes.js';
import { appendLedgerJournal, withMongoTransaction } from '../../services/ledger.service.js';
import { inspectExistingPaymentFoundation } from '../../services/rekhaPaymentMigrationPreflight.service.js';
import { createRekhaPaymentService } from '../../services/rekhaPayment.service.js';
import { createRekhaRefundService } from '../../services/rekhaRefund.service.js';
import RekhaPaymentAuditEvent from '../../models/RekhaPaymentAuditEvent.js';
import RekhaAssignmentOffer from '../../models/RekhaAssignmentOffer.js';
import RekhaOperationsAlert from '../../models/RekhaOperationsAlert.js';
import { acceptConfirmedBooking, getAuthorizedPatientMeetingCode, verifyCodeAndCheckIn } from '../../services/rekhaVisit.service.js';
import { verifyMeetingCode } from '../../services/rekhaMeetingCode.service.js';
import { createRekhaAssignmentOfferService, REKHA_ASSIGNMENT_OFFER_TTL_MS } from '../../services/rekhaAssignmentOffer.service.js';
import { migrateRekhaAssignmentOffers } from '../../scripts/migrate-rekha-assignment-offers.js';
import { listAdminRekhaBookings } from '../../controllers/adminRekhaBooking.controller.js';
import { listAdminRekhaRefunds } from '../../controllers/adminRekhaRefund.controller.js';
import helperRoutes from '../../routes/helper.routes.js';

const uri = process.env.MONGO_REKHA_TEST_URI;
let hospital;
let server;
let baseUrl;
let helperBaseUrl;
let ownerUser;
let ownerPatient;
let ownerToken;
let familyUser;
let familyPatient;
let familyToken;
let adminUser;
let adminToken;
let adminPricingBaseUrl;
let testPhoneSequence = 1000;

const hospitalPayload = () => ({
  name: 'Integration Hospital', address: { line1: '1 Main Road', city: 'Pune', state: 'Maharashtra', pinCode: '411001' },
  location: { type: 'Point', coordinates: [73.8, 18.5] }, timeZone: 'America/New_York',
  departments: [{ name: 'Cardiology', enabled: true }],
  opdHours: Array.from({ length: 7 }, (_, dayOfWeek) => ({ dayOfWeek, intervals: [{ start: '09:00', end: '11:00' }] })),
  rekhaEnabled: true,
  bookingConfig: { slotIntervalMinutes: 15, defaultSlotCapacity: 1, departmentCapacities: [], visitDurations: [{ code: 'half_day', label: 'Half day', minutes: 30 }] },
});

before(async () => {
  assert.ok(uri, 'MONGO_REKHA_TEST_URI must point to the disposable replica-set integration database');
  assert.match(uri, /oeja_rekha_it|oeja_rekha_test/, 'refusing to clear a database that is not explicitly named for Rekha integration tests');
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000 });
  process.env.JWT_SECRET ||= 'isolated-rekha-integration-test-secret';
  process.env.JWT_ACCESS_SECRET ||= 'isolated-rekha-access-integration-test-secret';
  process.env.REKHA_MEETING_CODE_SECRET ||= 'isolated-rekha-meeting-code-integration-secret-32bytes';
  const topology = await mongoose.connection.db.admin().command({ hello: 1 });
  assert.ok(topology.setName, 'real MongoDB replica-set topology is required for integration tests');
  assert.equal(topology.setName, 'rs0', 'integration tests require the configured rs0 replica set');
  assert.equal(topology.isWritablePrimary, true, 'integration tests require a writable replica-set primary');
  const buildInfo = await mongoose.connection.db.admin().command({ buildInfo: 1 });
  console.info(`Connected to MongoDB ${buildInfo.version}; replica set ${topology.setName}; writablePrimary=${topology.isWritablePrimary}`);
  await mongoose.connection.dropDatabase();
  await Promise.all([Hospital, Patient, User, Helper, VisitStep, PatientFamilyAccess, RekhaBooking, RekhaSlotInventory, RekhaAdminAuditEvent, RekhaAssignmentOffer, RekhaOperationsAlert].map((model) => model.createIndexes()));
  await migrateRekhaPaymentFoundation();
  await migrateRekhaAssignmentOffers();
  hospital = await Hospital.create(hospitalPayload());
  ownerUser = await User.create({ firstName: 'Owner', lastName: 'Tester', email: 'owner-it@example.test', password: 'IntegrationPass123!', phone: '9000000001', role: 'Patient' });
  ownerPatient = await Patient.create({ user: ownerUser._id });
  familyUser = await User.create({ firstName: 'Family', lastName: 'Tester', email: 'family-it@example.test', password: 'IntegrationPass123!', phone: '9000000002', role: 'Patient' });
  familyPatient = await Patient.create({ user: familyUser._id });
  ownerToken = jwt.sign({ id: ownerUser._id.toString(), role: 'Patient' }, process.env.JWT_SECRET);
  familyToken = jwt.sign({ id: familyUser._id.toString(), role: 'Patient' }, process.env.JWT_SECRET);
  adminUser = await User.create({ firstName: 'Admin', lastName: 'Tester', email: 'admin-pricing-it@example.test', password: 'IntegrationPass123!', phone: '9000000003', role: 'Admin' });
  adminToken = signAccess({ _id: adminUser._id, role: 'Admin' }, true);
  const app = express();
  app.use(express.json());
  app.use('/api/rekha/helpers', helperRoutes);
  app.use('/api/rekha', rekhaRoutes);
  app.use('/api/admin/rekha', rekhaPricingAdminRoutes);
  server = createServer(app);
  await new Promise((resolve) => server.listen(0, '0.0.0.0', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}/api/rekha`;
  helperBaseUrl = `http://127.0.0.1:${server.address().port}/api/rekha/helpers`;
  adminPricingBaseUrl = `http://127.0.0.1:${server.address().port}/api/admin/rekha/pricing-config`;
});

after(async () => { if (server) await new Promise((resolve) => server.close(resolve)); await mongoose.disconnect(); });

const hospitalDateOffset = (days) => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: hospital.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const today = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  const date = new Date(Date.UTC(Number(today.year), Number(today.month) - 1, Number(today.day) + days));
  return date.toISOString().slice(0, 10);
};
const tomorrowInHospital = () => hospitalDateOffset(1);
const bookingRequest = (token, key, body) => fetch(`${baseUrl}/bookings`, {
  method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', 'idempotency-key': key }, body: JSON.stringify(body),
});
const apiBookingBody = (extra = {}) => ({ patientId: ownerPatient._id.toString(), hospitalId: hospital._id.toString(), department: 'Cardiology', date: tomorrowInHospital(), slotStart: '09:00', duration: 'half_day', ...extra });

test('real MongoDB conditional updates allow only one client to claim the final capacity', async () => {
  const slot = makeSlotKeys(hospital, '2026-11-09', 30, 'Cardiology').find((entry) => entry.start === '09:00');
  const bookingIds = [new mongoose.Types.ObjectId(), new mongoose.Types.ObjectId()];
  const results = await Promise.allSettled(bookingIds.map((bookingId) => reserveSlotKeys({ hospital, date: '2026-11-09', keys: slot.keys, department: 'Cardiology', bookingId })));
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(results.filter((result) => result.status === 'rejected' && result.reason.code === 'SLOT_FULL').length, 1);
  const rows = await RekhaSlotInventory.find({ hospital: hospital._id, date: '2026-11-09' }).lean();
  assert.ok(rows.every((row) => row.activeBookingIds.length <= 1));
  await Promise.all(bookingIds.map((bookingId) => releaseSlotKeys({ hospitalId: hospital._id, date: '2026-11-09', keys: slot.keys, bookingId })));
});

test('real MongoDB unique indexes serialize competing inventory upserts and booking idempotency keys', async () => {
  const slot = makeSlotKeys(hospital, '2026-11-09', 30, 'Cardiology').find((entry) => entry.start === '09:00');
  await Promise.all(Array.from({ length: 12 }, (_, index) => RekhaSlotInventory.updateOne(
    { hospital: hospital._id, date: '2026-11-09', ...slot.keys[0] }, { $setOnInsert: { activeBookingIds: [] } }, { upsert: true },
  ).catch((error) => { if (error.code !== 11000) throw error; })));
  assert.equal(await RekhaSlotInventory.countDocuments({ hospital: hospital._id, date: '2026-11-09', ...slot.keys[0] }), 1);
  const bookingInput = { patient: new mongoose.Types.ObjectId(), bookedBy: new mongoose.Types.ObjectId(), hospital: hospital._id, department: 'Cardiology', date: '2026-11-09', slotStart: '09:00', slotOffsetMinutes: -300, durationCode: 'half_day', durationMinutes: 30, idempotencyKey: 'integration-idempotency-1', requestFingerprint: 'a'.repeat(64) };
  await RekhaBooking.create(bookingInput);
  await assert.rejects(RekhaBooking.create({ ...bookingInput, _id: new mongoose.Types.ObjectId() }), (error) => error.code === 11000);
});

test('assignment migration is idempotent and keeps required unique indexes ready', async () => {
  const result = await migrateRekhaAssignmentOffers();
  assert.equal(result.indexesInstalled, 0);
  assert.equal(await RekhaAssignmentOffer.collection.indexExists('uq_rekha_offer_booking_helper'), true);
  assert.equal(await RekhaAssignmentOffer.collection.indexExists('uq_rekha_offer_booking_sequence'), true);
  assert.equal(await RekhaAssignmentOffer.collection.indexExists('uq_rekha_offer_active_booking'), true);
  assert.equal(await assertRekhaIndexesReady(), true);
});

test('real MongoDB reservation compensation rolls back earlier intervals when a later interval is full', async () => {
  const slot = makeSlotKeys(hospital, '2026-11-09', 30, 'Cardiology').find((entry) => entry.start === '09:00');
  const second = slot.keys[1];
  const occupyingBookingId = new mongoose.Types.ObjectId();
  const partialBookingId = new mongoose.Types.ObjectId();
  await reserveSlotKeys({ hospital, date: '2026-11-09', keys: [second], department: 'Cardiology', bookingId: occupyingBookingId });
  await assert.rejects(reserveSlotKeys({ hospital, date: '2026-11-09', keys: slot.keys, department: 'Cardiology', bookingId: partialBookingId }), { code: 'SLOT_FULL' });
  for (const key of slot.keys) {
    const row = await RekhaSlotInventory.findOne({ hospital: hospital._id, date: '2026-11-09', ...key }).lean();
    assert.equal(row.activeBookingIds.some((id) => id.equals(partialBookingId)), false);
  }
});

test('real MongoDB expiry CAS releases only the expired booking and can be retried after worker restart', async () => {
  await Hospital.updateOne({ _id: hospital._id }, { $set: { 'bookingConfig.defaultSlotCapacity': 2 } });
  hospital.bookingConfig.defaultSlotCapacity = 2;
  const slot = makeSlotKeys(hospital, '2026-11-09', 30, 'Cardiology').find((entry) => entry.start === '10:00');
  const oldId = new mongoose.Types.ObjectId();
  const newId = new mongoose.Types.ObjectId();
  await reserveSlotKeys({ hospital, date: '2026-11-09', keys: slot.keys, department: 'Cardiology', bookingId: oldId });
  await reserveSlotKeys({ hospital, date: '2026-11-09', keys: slot.keys, department: 'Cardiology', bookingId: newId });
  const booking = await RekhaBooking.create({ _id: oldId, patient: new mongoose.Types.ObjectId(), bookedBy: new mongoose.Types.ObjectId(), hospital: hospital._id, department: 'Cardiology', date: '2026-11-09', slotStart: slot.start, slotOffsetMinutes: slot.offsetMinutes, durationCode: 'half_day', durationMinutes: 30, status: 'pending_payment', expiresAt: new Date(0), reservedSlotKeys: slot.keys, capacityReservationState: 'held' });
  const competing = await RekhaBooking.create({ _id: newId, patient: new mongoose.Types.ObjectId(), bookedBy: new mongoose.Types.ObjectId(), hospital: hospital._id, department: 'Cardiology', date: '2026-11-09', slotStart: slot.start, slotOffsetMinutes: slot.offsetMinutes, durationCode: 'half_day', durationMinutes: 30, status: 'confirmed', reservedSlotKeys: slot.keys, capacityReservationState: 'held' });
  await processRekhaBookingRecovery(new Date(), { hospitalModel: Hospital });
  await processRekhaBookingRecovery(new Date(), { hospitalModel: Hospital });
  const row = await RekhaSlotInventory.findOne({ hospital: hospital._id, date: '2026-11-09', ...slot.keys[0] }).lean();
  const expired = await RekhaBooking.findById(booking._id).lean();
  assert.equal(row.activeBookingIds.some((id) => id.equals(oldId)), false);
  assert.equal(row.activeBookingIds.some((id) => id.equals(newId)), true);
  assert.equal(expired.capacityReservationState, 'released');
  assert.equal((await RekhaBooking.findById(competing._id)).status, 'confirmed');
});

test('real MongoDB cancellation release is idempotent and preserves another booking ID', async () => {
  const slot = makeSlotKeys(hospital, '2026-11-09', 30, 'Cardiology').find((entry) => entry.start === '10:30');
  const cancelledId = new mongoose.Types.ObjectId();
  const otherId = new mongoose.Types.ObjectId();
  await reserveSlotKeys({ hospital, date: '2026-11-09', keys: slot.keys, department: 'Cardiology', bookingId: cancelledId });
  await reserveSlotKeys({ hospital, date: '2026-11-09', keys: slot.keys, department: 'Cardiology', bookingId: otherId });
  const input = { hospitalId: hospital._id, date: '2026-11-09', keys: slot.keys, bookingId: cancelledId };
  await releaseSlotKeys(input);
  await releaseSlotKeys(input);
  for (const key of slot.keys) {
    const row = await RekhaSlotInventory.findOne({ hospital: hospital._id, date: '2026-11-09', ...key }).lean();
    assert.equal(row.activeBookingIds.some((id) => id.equals(cancelledId)), false);
    assert.equal(row.activeBookingIds.some((id) => id.equals(otherId)), true);
  }
});

test('real recovery resumes safely after a crash partway through capacity release', async () => {
  await Hospital.updateOne({ _id: hospital._id }, { $set: { 'bookingConfig.defaultSlotCapacity': 2 } });
  hospital.bookingConfig.defaultSlotCapacity = 2;
  const date = hospitalDateOffset(2);
  const slot = makeSlotKeys(hospital, date, 30, 'Cardiology').find((entry) => entry.start === '09:00');
  const recoveringId = new mongoose.Types.ObjectId();
  const confirmedId = new mongoose.Types.ObjectId();
  await reserveSlotKeys({ hospital, date, keys: slot.keys, department: 'Cardiology', bookingId: recoveringId });
  await reserveSlotKeys({ hospital, date, keys: slot.keys, department: 'Cardiology', bookingId: confirmedId });
  await RekhaBooking.create({ _id: recoveringId, patient: ownerPatient._id, bookedBy: ownerUser._id, hospital: hospital._id, department: 'Cardiology', date, slotStart: slot.start, slotOffsetMinutes: slot.offsetMinutes, durationCode: 'half_day', durationMinutes: 30, status: 'cancelled', reservedSlotKeys: slot.keys, capacityReservationState: 'releasing' });
  await RekhaBooking.create({ _id: confirmedId, patient: ownerPatient._id, bookedBy: ownerUser._id, hospital: hospital._id, department: 'Cardiology', date, slotStart: slot.start, slotOffsetMinutes: slot.offsetMinutes, durationCode: 'half_day', durationMinutes: 30, status: 'confirmed', reservedSlotKeys: slot.keys, capacityReservationState: 'held' });
  const interruptedWorker = `
    import mongoose from 'mongoose';
    import { processRekhaBookingRecovery } from './services/rekhaBookingExpiry.service.js';
    import { releaseSlotKeys } from './services/rekhaSlot.service.js';
    await mongoose.connect(process.env.MONGO_REKHA_TEST_URI);
    try {
      await processRekhaBookingRecovery(new Date(), { release: async ({ hospitalId, date, keys, bookingId }) => {
        await releaseSlotKeys({ hospitalId, date, keys: [keys[0]], bookingId });
        throw new Error('simulated worker crash after one interval release');
      }});
      process.exitCode = 2;
    } catch { process.exitCode = 42; }
    finally { await mongoose.disconnect(); }
  `;
  const crashed = spawnSync(process.execPath, ['--input-type=module', '-e', interruptedWorker], { cwd: process.cwd(), env: { ...process.env, MONGO_REKHA_TEST_URI: uri }, encoding: 'utf8' });
  assert.equal(crashed.status, 42, crashed.stderr);
  const first = await RekhaSlotInventory.findOne({ hospital: hospital._id, date, ...slot.keys[0] }).lean();
  const second = await RekhaSlotInventory.findOne({ hospital: hospital._id, date, ...slot.keys[1] }).lean();
  assert.equal(first.activeBookingIds.some((id) => id.equals(recoveringId)), false);
  assert.equal(second.activeBookingIds.some((id) => id.equals(recoveringId)), true);
  const restartedWorker = `
    import mongoose from 'mongoose';
    import { processRekhaBookingRecovery } from './services/rekhaBookingExpiry.service.js';
    await mongoose.connect(process.env.MONGO_REKHA_TEST_URI);
    try { await processRekhaBookingRecovery(new Date()); }
    finally { await mongoose.disconnect(); }
  `;
  const restarted = spawnSync(process.execPath, ['--input-type=module', '-e', restartedWorker], { cwd: process.cwd(), env: { ...process.env, MONGO_REKHA_TEST_URI: uri }, encoding: 'utf8' });
  assert.equal(restarted.status, 0, restarted.stderr);
  for (const key of slot.keys) {
    const row = await RekhaSlotInventory.findOne({ hospital: hospital._id, date, ...key }).lean();
    assert.equal(row.activeBookingIds.some((id) => id.equals(recoveringId)), false);
    assert.equal(row.activeBookingIds.some((id) => id.equals(confirmedId)), true);
  }
});

test('real MongoDB audit outbox relay survives delivery retry without duplicate events', async () => {
  const event = makeHospitalAuditOutboxEvent({ adminActorId: new mongoose.Types.ObjectId(), action: 'HOSPITAL_UPDATED', requestId: 'integration-audit-1', changedFields: ['bookingConfig'] });
  await Hospital.updateOne({ _id: hospital._id }, { $push: { auditOutbox: event } });
  assert.equal(await relayHospitalAuditOutbox(), 1);
  assert.equal(await relayHospitalAuditOutbox(), 0);
  assert.equal(await RekhaAdminAuditEvent.countDocuments({ _id: event._id }), 1);
  assert.equal((await Hospital.findById(hospital._id).select('+auditOutbox')).auditOutbox.length, 0);
});

test('real audit outbox relay retries after audit insert succeeds but outbox removal fails', async () => {
  const event = makeHospitalAuditOutboxEvent({ adminActorId: new mongoose.Types.ObjectId(), action: 'HOSPITAL_UPDATED', requestId: 'integration-audit-crash-window', changedFields: ['bookingConfig'] });
  await Hospital.updateOne({ _id: hospital._id }, { $push: { auditOutbox: event } });
  let failRemoval = true;
  const hospitalModel = {
    find: (...args) => Hospital.find(...args),
    updateOne: (...args) => {
      if (failRemoval) { failRemoval = false; throw new Error('simulated crash after durable audit insert'); }
      return Hospital.updateOne(...args);
    },
  };
  await assert.rejects(relayHospitalAuditOutbox({ hospitalModel }), /simulated crash/);
  assert.equal(await RekhaAdminAuditEvent.countDocuments({ _id: event._id }), 1);
  assert.equal((await Hospital.findById(hospital._id).select('+auditOutbox')).auditOutbox.some((entry) => entry._id.equals(event._id)), true);
  assert.equal(await relayHospitalAuditOutbox(), 1);
  assert.equal(await RekhaAdminAuditEvent.countDocuments({ _id: event._id }), 1);
  assert.equal((await Hospital.findById(hospital._id).select('+auditOutbox')).auditOutbox.some((entry) => entry._id.equals(event._id)), false);
});

test('real API scopes idempotency to the caller, conflicts on payload mismatch, and shares default capacity', async () => {
  const body = apiBookingBody();
  const key = `api-idempotency-${new mongoose.Types.ObjectId()}`;
  const [first, second] = await Promise.all([bookingRequest(ownerToken, key, body), bookingRequest(ownerToken, key, body)]);
  const responses = await Promise.all([first.json(), second.json()]);
  assert.ok([200, 201, 202].includes(first.status));
  assert.ok([200, 201, 202].includes(second.status));
  assert.equal(responses[0].booking._id, responses[1].booking._id);
  assert.equal(await RekhaBooking.countDocuments({ bookedBy: ownerUser._id, idempotencyKey: key }), 1);
  const mismatch = await bookingRequest(ownerToken, key, { ...body, slotStart: '09:30' });
  assert.equal(mismatch.status, 409);
  const booking = await RekhaBooking.findById(responses[0].booking._id).select('+reservedSlotKeys');
  assert.ok(booking.reservedSlotKeys.every((slotKey) => slotKey.departmentKey === SHARED_CAPACITY_DEPARTMENT_KEY));
  const rows = await RekhaSlotInventory.find({ hospital: hospital._id, date: body.date, departmentKey: SHARED_CAPACITY_DEPARTMENT_KEY }).lean();
  assert.ok(rows.some((row) => row.activeBookingIds.some((id) => id.equals(booking._id))));
  assert.equal(rows.reduce((count, row) => count + row.activeBookingIds.filter((id) => id.equals(booking._id)).length, 0), booking.reservedSlotKeys.length);
  const callerScopedBody = { ...apiBookingBody({ slotStart: '10:30' }), patientId: familyPatient._id.toString() };
  const [ownerScoped, familyScoped] = await Promise.all([
    bookingRequest(ownerToken, `caller-scope-${new mongoose.Types.ObjectId()}`, { ...callerScopedBody, patientId: ownerPatient._id.toString(), slotStart: '09:30' }),
    bookingRequest(familyToken, key, callerScopedBody),
  ]);
  assert.ok([201, 202].includes(ownerScoped.status));
  assert.ok([201, 202].includes(familyScoped.status));
  assert.notEqual((await ownerScoped.json()).booking._id, (await familyScoped.json()).booking._id);
});

test('real MongoDB expiry and confirmation compare-and-set race has one valid winner', async () => {
  const date = tomorrowInHospital();
  const slot = makeSlotKeys(hospital, date, 30, 'Cardiology').find((entry) => entry.start === '10:00');
  const bookingId = new mongoose.Types.ObjectId();
  await reserveSlotKeys({ hospital, date, keys: slot.keys, department: 'Cardiology', bookingId });
  const expiresAt = new Date(Date.now() + 1000);
  await RekhaBooking.create({ _id: bookingId, patient: ownerPatient._id, bookedBy: ownerUser._id, hospital: hospital._id, department: 'Cardiology', date, slotStart: slot.start, slotOffsetMinutes: slot.offsetMinutes, durationCode: 'half_day', durationMinutes: 30, status: 'pending_payment', expiresAt, reservedSlotKeys: slot.keys, capacityReservationState: 'held' });
  const confirm = RekhaBooking.findOneAndUpdate({ _id: bookingId, status: 'pending_payment', capacityReservationState: 'held', expiresAt: { $gt: new Date() } }, { $set: { status: 'confirmed', expiresAt: null } }, { new: true });
  const expire = processRekhaBookingRecovery(new Date(expiresAt.getTime() + 1), { hospitalModel: Hospital });
  const [confirmation] = await Promise.all([confirm, expire]);
  await processRekhaBookingRecovery(new Date());
  const result = await RekhaBooking.findById(bookingId).lean();
  const row = await RekhaSlotInventory.findOne({ hospital: hospital._id, date, ...slot.keys[0] }).lean();
  if (confirmation) {
    assert.equal(result.status, 'confirmed');
    assert.equal(result.capacityReservationState, 'held');
    assert.ok(row.activeBookingIds.some((id) => id.equals(bookingId)));
  } else {
    assert.equal(result.status, 'expired');
    assert.equal(result.capacityReservationState, 'released');
    assert.equal(row.activeBookingIds.some((id) => id.equals(bookingId)), false);
  }
});

test('real API allows tracking-only family access to view but not cancel; booking permission allows cancellation', async () => {
  const body = apiBookingBody({ slotStart: '10:00' });
  const key = `family-cancel-${new mongoose.Types.ObjectId()}`;
  const createdResponse = await bookingRequest(ownerToken, key, body);
  assert.ok([201, 202].includes(createdResponse.status));
  const created = await createdResponse.json();
  const access = await PatientFamilyAccess.create({ patient: ownerPatient._id, ownerUser: ownerUser._id, familyUser: familyUser._id, canBook: false, canTrack: true });
  const tracked = await fetch(`${baseUrl}/bookings/${created.booking._id}`, { headers: { authorization: `Bearer ${familyToken}` } });
  assert.equal(tracked.status, 200);
  const forbiddenCancel = await fetch(`${baseUrl}/bookings/${created.booking._id}/cancel`, { method: 'POST', headers: { authorization: `Bearer ${familyToken}` } });
  assert.equal(forbiddenCancel.status, 404);
  await PatientFamilyAccess.updateOne({ _id: access._id }, { $set: { canBook: true } });
  const allowedCancel = await fetch(`${baseUrl}/bookings/${created.booking._id}/cancel`, { method: 'POST', headers: { authorization: `Bearer ${familyToken}` } });
  assert.ok([200, 202].includes(allowedCancel.status));
  await PatientFamilyAccess.deleteOne({ _id: access._id });
});

test('real API cancellation during an in-flight reservation is recovered without releasing another booking', async () => {
  await Hospital.updateOne({ _id: hospital._id }, { $set: { 'bookingConfig.defaultSlotCapacity': 2 } });
  hospital.bookingConfig.defaultSlotCapacity = 2;
  const date = hospitalDateOffset(3);
  const slot = makeSlotKeys(hospital, date, 30, 'Cardiology').find((entry) => entry.start === '09:00');
  const otherBookingId = new mongoose.Types.ObjectId();
  await reserveSlotKeys({ hospital, date, keys: slot.keys, department: 'Cardiology', bookingId: otherBookingId });
  let enteredSecondReservationResolve;
  let enteredSecondReservationResolved = false;
  const enteredSecondReservation = new Promise((resolve) => { enteredSecondReservationResolve = resolve; });
  let releaseSecondReservation;
  const secondReservationGate = new Promise((resolve) => { releaseSecondReservation = resolve; });
  const originalUpdateOne = RekhaSlotInventory.updateOne;
  RekhaSlotInventory.updateOne = function (query, update, ...rest) {
    if (update?.$addToSet && query.slotStart === slot.keys[1].slotStart && !enteredSecondReservationResolved) {
      enteredSecondReservationResolved = true;
      enteredSecondReservationResolve();
      return secondReservationGate.then(() => originalUpdateOne.call(this, query, update, ...rest));
    }
    return originalUpdateOne.call(this, query, update, ...rest);
  };
  const key = `cancel-race-${new mongoose.Types.ObjectId()}`;
  let creation;
  try {
    creation = bookingRequest(ownerToken, key, { ...apiBookingBody({ date, slotStart: '09:00' }) });
    await enteredSecondReservation;
    const pending = await RekhaBooking.findOne({ bookedBy: ownerUser._id, idempotencyKey: key }).select('+reservationLeaseUntil');
    assert.ok(pending);
    const cancellation = await fetch(`${baseUrl}/bookings/${pending._id}/cancel`, { method: 'POST', headers: { authorization: `Bearer ${ownerToken}` } });
    assert.equal(cancellation.status, 202);
    const firstRowBeforeRecovery = await RekhaSlotInventory.findOne({ hospital: hospital._id, date, ...slot.keys[0] }).lean();
    assert.equal(firstRowBeforeRecovery.activeBookingIds.some((id) => id.equals(otherBookingId)), true);
    releaseSecondReservation();
    const createResult = await creation;
    assert.equal(createResult.status, 500);
    await RekhaBooking.updateOne({ _id: pending._id }, { $set: { reservationLeaseUntil: new Date(0) } });
    await processRekhaBookingRecovery(new Date());
    const recovered = await RekhaBooking.findById(pending._id).lean();
    assert.equal(recovered.capacityReservationState, 'released');
    for (const inventoryKey of slot.keys) {
      const row = await RekhaSlotInventory.findOne({ hospital: hospital._id, date, ...inventoryKey }).lean();
      assert.equal(row.activeBookingIds.some((id) => id.equals(pending._id)), false);
      assert.equal(row.activeBookingIds.some((id) => id.equals(otherBookingId)), true);
    }
  } finally {
    releaseSecondReservation?.();
    RekhaSlotInventory.updateOne = originalUpdateOne;
  }
});

test('real readiness endpoint fails closed when required MongoDB index options are absent or wrong', async () => {
  const auth = { authorization: `Bearer ${ownerToken}` };
  const indexes = await RekhaSlotInventory.collection.indexes();
  const slotIndex = indexes.find((index) => index.unique && index.key.offsetMinutes === 1 && index.key.departmentKey === 1);
  assert.ok(slotIndex);
  await RekhaSlotInventory.collection.dropIndex(slotIndex.name);
  resetRekhaIndexReadinessCache();
  const missing = await fetch(`${baseUrl}/bookings`, { headers: auth });
  assert.equal(missing.status, 503);
  await RekhaSlotInventory.collection.createIndex({ hospital: 1, date: 1, slotStart: 1, offsetMinutes: 1, departmentKey: 1 }, { unique: true, sparse: true });
  resetRekhaIndexReadinessCache();
  const alteredOptions = await fetch(`${baseUrl}/bookings`, { headers: auth });
  assert.equal(alteredOptions.status, 503);
  await RekhaSlotInventory.collection.dropIndex('hospital_1_date_1_slotStart_1_offsetMinutes_1_departmentKey_1');
  await RekhaSlotInventory.collection.createIndex({ hospital: 1, date: 1, slotStart: 1, offsetMinutes: 1, departmentKey: 1 }, { unique: true });
  const bookingIndexes = await RekhaBooking.collection.indexes();
  const idempotencyIndex = bookingIndexes.find((index) => index.unique && index.key.bookedBy === 1 && index.key.idempotencyKey === 1);
  await RekhaBooking.collection.dropIndex(idempotencyIndex.name);
  await RekhaBooking.collection.createIndex({ bookedBy: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $exists: true } } });
  resetRekhaIndexReadinessCache();
  const wrongOptions = await fetch(`${baseUrl}/bookings`, { headers: auth });
  assert.equal(wrongOptions.status, 503);
  await RekhaBooking.collection.dropIndex('bookedBy_1_idempotencyKey_1');
  await RekhaBooking.collection.createIndex({ bookedBy: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } });
  resetRekhaIndexReadinessCache();
  const ready = await fetch(`${baseUrl}/bookings`, { headers: auth });
  assert.equal(ready.status, 200);
});

test('real MongoDB family access revocation immediately removes booking and tracking authorization', async () => {
  const patientId = new mongoose.Types.ObjectId();
  const ownerUser = new mongoose.Types.ObjectId();
  const familyUser = new mongoose.Types.ObjectId();
  const patient = await Patient.create({ _id: patientId, user: ownerUser });
  const access = await PatientFamilyAccess.create({ patient: patient._id, ownerUser, familyUser, canBook: true, canTrack: true });
  assert.deepEqual(await getAuthorizedPatientIds({ userId: familyUser, permission: 'canBook' }), [patient._id.toString()]);
  await PatientFamilyAccess.updateOne({ _id: access._id }, { $set: { revokedAt: new Date(), canBook: false, canTrack: false } });
  assert.deepEqual(await getAuthorizedPatientIds({ userId: familyUser, permission: 'canBook' }), []);
  assert.deepEqual(await getAuthorizedPatientIds({ userId: familyUser, permission: 'canTrack' }), []);
});

test('real replica set installs and verifies payment indexes and transaction capability', async () => {
  assert.equal(await assertPaymentInfrastructureReady({ force: true }), true);
  const indexes = await RekhaPayment.collection.indexes();
  const orderIndex = indexes.find((index) => index.name === 'uq_rekha_payment_provider_order');
  assert.equal(orderIndex?.unique, true);
  assert.deepEqual(orderIndex?.partialFilterExpression, { providerOrderId: { $type: 'string' } });
  const auditCount = await PricingAuditEvent.countDocuments({ pricingConfigVersion: 1, action: 'PRICING_INITIALIZED' });
  assert.equal(auditCount, 1);
});

test('pricing endpoints authorize Admins and concurrent publication creates one version with one audit event', async () => {
  const current = await fetch(`${baseUrl}/pricing`);
  assert.equal(current.status, 200);
  assert.deepEqual((await current.json()).pricing.components.REKHA_HALF, { amountPaise: 14900, availableForBooking: true });

  const unauthorized = await fetch(adminPricingBaseUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ expectedVersion: 1, pricesPaise: { REKHA_HALF: 15000, REKHA_FULL: 25000, REKHA_EXTRA_30: 4000 } }) });
  assert.equal(unauthorized.status, 401);
  const forbidden = await fetch(adminPricingBaseUrl, { method: 'POST', headers: { authorization: `Bearer ${ownerToken}`, 'content-type': 'application/json' }, body: JSON.stringify({ expectedVersion: 1, pricesPaise: { REKHA_HALF: 15000, REKHA_FULL: 25000, REKHA_EXTRA_30: 4000 } }) });
  assert.equal(forbidden.status, 403);
  assert.equal(await PricingAuditEvent.countDocuments({ pricingConfigVersion: 2 }), 0);

  const publishBody = JSON.stringify({ expectedVersion: 1, pricesPaise: { REKHA_HALF: 15001, REKHA_FULL: 25001, REKHA_EXTRA_30: 4000 } });
  const headers = { authorization: `Bearer ${adminToken}`, 'content-type': 'application/json' };
  const outcomes = await Promise.all([
    fetch(adminPricingBaseUrl, { method: 'POST', headers: { ...headers, 'x-request-id': 'pricing-race-a' }, body: publishBody }),
    fetch(adminPricingBaseUrl, { method: 'POST', headers: { ...headers, 'x-request-id': 'pricing-race-b' }, body: publishBody }),
  ]);
  assert.deepEqual(outcomes.map((response) => response.status).sort(), [201, 409]);
  assert.equal(await PricingConfig.countDocuments({ version: 2 }), 1);
  const audit = await PricingAuditEvent.findOne({ pricingConfigVersion: 2 }).lean();
  assert.equal(audit.adminActorId.toString(), adminUser._id.toString());
  assert.ok(['pricing-race-a', 'pricing-race-b'].includes(audit.requestId));
  assert.equal(await PricingAuditEvent.countDocuments({ pricingConfigVersion: 2 }), 1);

  const history = await fetch(`${adminPricingBaseUrl}/history?limit=10`, { headers: { authorization: `Bearer ${adminToken}` } });
  assert.equal(history.status, 200);
  assert.deepEqual((await history.json()).versions.map((entry) => entry.version), [2, 1]);

  await assert.rejects(PricingConfig.updateOne({ version: 2 }, { $set: { 'pricesPaise.REKHA_HALF': 1 } }), /immutable/);
});

test('real Rekha booking API snapshots server pricing, ignores no client amount, and preserves old unpriced bookings as ineligible', async () => {
  const injectedAmount = await bookingRequest(ownerToken, `price-injection-${new mongoose.Types.ObjectId()}`, apiBookingBody({ amountPaise: 1 }));
  assert.equal(injectedAmount.status, 400);

  const date = hospitalDateOffset(5);
  const key = `price-snapshot-${new mongoose.Types.ObjectId()}`;
  const response = await bookingRequest(ownerToken, key, apiBookingBody({ date, slotStart: '09:00' }));
  assert.equal(response.status, 201);
  const { booking: created } = await response.json();
  assert.deepEqual(created.priceSnapshot, {
    pricingConfigVersion: 2,
    components: [{ code: 'REKHA_HALF', amountPaise: 15001 }],
    totalAmountPaise: 15001,
    currency: 'INR',
    refundPolicyVersion: 1,
  });
  const storedBefore = await RekhaBooking.findById(created._id).lean();
  await RekhaBooking.updateOne({ _id: created._id }, { $set: { 'priceSnapshot.totalAmountPaise': 1 } });
  const storedAfter = await RekhaBooking.findById(created._id).lean();
  assert.equal(storedAfter.priceSnapshot.totalAmountPaise, storedBefore.priceSnapshot.totalAmountPaise);
  assert.equal(isBookingPaymentEligible(storedAfter), true);

  const legacy = await RekhaBooking.create({ patient: ownerPatient._id, bookedBy: ownerUser._id, hospital: hospital._id, department: 'Cardiology', date, slotStart: '10:00', durationCode: 'half_day', durationMinutes: 30, status: 'pending_payment', expiresAt: new Date(Date.now() + 60_000), capacityReservationState: 'held', reservedSlotKeys: [] });
  assert.equal(isBookingPaymentEligible(legacy.toObject()), false);
});

test('payment, webhook, refund, and ledger business references reject duplicates in MongoDB', async () => {
  const paymentInput = {
    booking: new mongoose.Types.ObjectId(), bookedBy: ownerUser._id, attempt: 1,
    idempotencyKey: `payment-${new mongoose.Types.ObjectId()}`, amountPaise: 14900,
    pricingConfigVersion: 1, priceComponents: [{ code: 'REKHA_HALF', amountPaise: 14900 }], providerEnvironment: 'test',
    providerOrderId: `order_${new mongoose.Types.ObjectId()}`,
  };
  const payment = await RekhaPayment.create(paymentInput);
  await assert.rejects(RekhaPayment.create({ ...paymentInput, _id: new mongoose.Types.ObjectId(), booking: new mongoose.Types.ObjectId(), attempt: 2 }), (error) => error.code === 11000);
  await assert.rejects(RekhaPayment.create({ ...paymentInput, _id: new mongoose.Types.ObjectId(), booking: new mongoose.Types.ObjectId(), attempt: 3, idempotencyKey: 'blank-order-test', providerOrderId: '' }));
  await assert.rejects(RekhaPayment.updateOne({ _id: payment._id }, { $set: { providerOrderId: '   ' } }), /must not be blank/);
  await RekhaPayment.create({ ...paymentInput, _id: new mongoose.Types.ObjectId(), booking: new mongoose.Types.ObjectId(), attempt: 4, idempotencyKey: 'null-provider-refs', providerOrderId: null, providerPaymentId: null });
  await RekhaPayment.create({ ...paymentInput, _id: new mongoose.Types.ObjectId(), booking: new mongoose.Types.ObjectId(), attempt: 5, idempotencyKey: 'missing-provider-refs', providerOrderId: undefined, providerPaymentId: undefined });
  await assert.rejects(WebhookEvent.create({ provider: 'razorpay', providerEnvironment: 'test', eventId: 'evt-unique-integration', eventType: 'payment.captured', payloadHash: 'a'.repeat(64) }).then(() => WebhookEvent.create({ provider: 'razorpay', providerEnvironment: 'test', eventId: 'evt-unique-integration', eventType: 'payment.captured', payloadHash: 'b'.repeat(64) })), (error) => error.code === 11000);
  await assert.rejects(WebhookEvent.deleteOne({ eventId: 'evt-unique-integration' }), /cannot be deleted/);
  const refundInput = { payment: payment._id, booking: payment.booking, idempotencyKey: 'refund-unique-integration', amountPaise: 500, policyVersion: 1, reason: 'cancellation_late' };
  await RefundOperation.create(refundInput);
  await assert.rejects(RefundOperation.create({ ...refundInput, _id: new mongoose.Types.ObjectId() }), (error) => error.code === 11000);
  await assert.rejects(RefundOperation.create({ ...refundInput, idempotencyKey: 'blank-refund-id', providerRefundId: '  ' }));
  await assert.rejects(RefundOperation.updateOne({ payment: payment._id }, { $set: { providerRefundId: '' } }), /must not be blank/);
  await RefundOperation.create({ ...refundInput, payment: new mongoose.Types.ObjectId(), idempotencyKey: 'null-refund-id', providerRefundId: null });
  await RefundOperation.create({ ...refundInput, payment: new mongoose.Types.ObjectId(), idempotencyKey: 'missing-refund-id', providerRefundId: undefined });
  await assert.rejects(RefundOperation.create({ ...refundInput, idempotencyKey: 'duplicate-reason', determinationAuditEventId: new mongoose.Types.ObjectId() }), (error) => error.code === 11000);
  await assert.rejects(RefundOperation.deleteOne({ payment: payment._id }), /cannot be deleted/);
  const journalEntries = [
    { account: 'CUSTOMER_FUNDS_HELD', side: 'debit', amountPaise: 14900 },
    { account: 'PLATFORM_COMMISSION_REVENUE', side: 'credit', amountPaise: 14900 },
  ];
  const sourceId = `test-allocation-${new mongoose.Types.ObjectId()}`;
  const journal = { sourceKey: `arbitrary-first-${new mongoose.Types.ObjectId()}`, sourceType: 'allocation', sourceId, amountPaise: 14900 };
  await withMongoTransaction((session) => appendLedgerJournal({ journal, entries: journalEntries, session }));
  await assert.rejects(withMongoTransaction((session) => appendLedgerJournal({
    journal: { ...journal, sourceKey: `different-arbitrary-key-${new mongoose.Types.ObjectId()}` }, entries: journalEntries, session,
  })), (error) => error.code === 11000);
  assert.equal(await LedgerJournal.countDocuments({ sourceType: 'allocation', sourceId }), 1);
  await assert.rejects(LedgerJournal.create({ sourceType: 'allocation', sourceId: 'outside-service', sourceKey: 'noncanonical', amountPaise: 14900, lineCount: 2 }), /active transaction/);
  await assert.rejects(LedgerEntry.create({ journal: new mongoose.Types.ObjectId(), lineNumber: 1, account: 'CUSTOMER_FUNDS_HELD', side: 'debit', amountPaise: 1 }), /active transaction/);
});

test('real MongoDB transaction appends a balanced ledger journal and entries atomically', async () => {
  const sourceKey = `integration-foundation-journal-${new mongoose.Types.ObjectId()}`;
  let journalId;
  await withMongoTransaction(async (session) => {
    const journal = await appendLedgerJournal({
      journal: { sourceKey, sourceType: 'allocation', sourceId: 'integration-foundation', amountPaise: 300, currency: 'INR' },
      entries: [
        { account: 'CUSTOMER_FUNDS_HELD', side: 'debit', amountPaise: 300 },
        { account: 'PLATFORM_COMMISSION_REVENUE', side: 'credit', amountPaise: 300 },
      ],
      session,
    });
    journalId = journal._id;
  });
  assert.equal(await LedgerJournal.countDocuments({ sourceType: 'allocation', sourceId: 'integration-foundation' }), 1);
  const entries = await LedgerEntry.find({ journal: journalId }).lean();
  assert.equal(entries.length, 2);
  assert.equal(entries.filter((entry) => entry.side === 'debit').reduce((sum, entry) => sum + entry.amountPaise, 0), 300);
  assert.equal(entries.filter((entry) => entry.side === 'credit').reduce((sum, entry) => sum + entry.amountPaise, 0), 300);
  await assert.rejects(LedgerJournal.updateOne({ _id: journalId }, { $set: { amountPaise: 1 } }), /append-only/);
  await assert.rejects(LedgerEntry.updateOne({ journal: journalId }, { $set: { amountPaise: 1 } }), /append-only/);
  await assert.rejects(LedgerEntry.deleteOne({ journal: journalId }), /append-only/);
  await assert.rejects(withMongoTransaction((session) => appendLedgerJournal({
    journal: { sourceKey: `${sourceKey}-bad`, sourceType: 'allocation', sourceId: 'bad', amountPaise: 300 },
    entries: [{ account: 'CUSTOMER_FUNDS_HELD', side: 'debit', amountPaise: 301 }, { account: 'PLATFORM_COMMISSION_REVENUE', side: 'credit', amountPaise: 300 }],
    session,
  })), /balance/);
  assert.equal(await LedgerJournal.countDocuments({ sourceType: 'allocation', sourceId: 'bad' }), 0);
});

test('real MongoDB rolls back both journal and entries when the surrounding transaction aborts', async () => {
  const sourceId = `rollback-${new mongoose.Types.ObjectId()}`;
  const entryCountBefore = await LedgerEntry.countDocuments();
  await assert.rejects(withMongoTransaction(async (session) => {
    await appendLedgerJournal({
      journal: { sourceType: 'refund', sourceId, amountPaise: 250 },
      entries: [
        { account: 'CUSTOMER_REFUND_PAYABLE', side: 'debit', amountPaise: 250 },
        { account: 'CUSTOMER_FUNDS_HELD', side: 'credit', amountPaise: 250 },
      ],
      session,
    });
    throw new Error('force rollback');
  }), /force rollback/);
  assert.equal(await LedgerJournal.countDocuments({ sourceType: 'refund', sourceId }), 0);
  assert.equal(await LedgerEntry.countDocuments(), entryCountBefore);
});

const makePaymentService = ({ status = 'captured', entryModel = LedgerEntry, onOrder = () => {} } = {}) => {
  let orderSequence = 0;
  const orderPaymentIds = new Map();
  const providerFactory = () => ({
    orders: { create: async ({ amount, currency, receipt }) => {
      onOrder();
      const nonce = new mongoose.Types.ObjectId().toString();
      const id = `order_rekha_it_${nonce}`;
      const paymentId = `pay_rekha_it_${++orderSequence}_${nonce}`;
      orderPaymentIds.set(id, { paymentId, amount, currency });
      return { id, amount, currency, receipt };
    } },
    payments: { fetch: async (paymentId) => {
      const row = [...orderPaymentIds.entries()].find(([, details]) => details.paymentId === paymentId);
      if (!row) throw new Error('Unknown mock payment ID');
      return { id: paymentId, order_id: row[0], amount: row[1].amount, currency: row[1].currency, status };
    } },
  });
  return createRekhaPaymentService({ providerFactory, environmentFactory: () => 'test', readiness: async () => true, paymentSignatureVerifier: () => true, webhookSignatureVerifier: () => true, entryModel });
};

const makePayableBooking = async ({ status = 'pending_payment', slotStart = '09:00', expiresAt = new Date(Date.now() + 10 * 60_000) } = {}) => RekhaBooking.create({
  patient: ownerPatient._id, bookedBy: ownerUser._id, hospital: hospital._id, department: 'Cardiology',
  date: hospitalDateOffset(1), slotStart, durationCode: 'half_day', durationMinutes: 30,
  status, expiresAt, capacityReservationState: 'held', reservedSlotKeys: [],
  priceSnapshot: { pricingConfigVersion: 1, components: [{ code: 'REKHA_HALF', amountPaise: 14900 }], totalAmountPaise: 14900, currency: 'INR', refundPolicyVersion: 1 },
});

const makeCapturedAssignmentBooking = async () => {
  const booking = await RekhaBooking.create({
    patient: ownerPatient._id, bookedBy: ownerUser._id, hospital: hospital._id, department: 'Cardiology',
    date: hospitalDateOffset(2), slotStart: '09:00', slotOffsetMinutes: -300,
    durationCode: 'half_day', durationMinutes: 30, status: 'confirmed', expiresAt: null,
    capacityReservationState: 'held', reservedSlotKeys: [], assignmentState: 'pending',
    assignmentOfferCount: 0, activeAssignmentOffer: null, assignmentNextActionAt: new Date(Date.now() - 1),
    assignmentRequestId: `assignment-fixture-${new mongoose.Types.ObjectId()}`,
    priceSnapshot: { pricingConfigVersion: 1, components: [{ code: 'REKHA_HALF', amountPaise: 14900 }], totalAmountPaise: 14900, currency: 'INR', refundPolicyVersion: 1 },
  });
  const reference = new mongoose.Types.ObjectId().toString();
  const payment = await RekhaPayment.create({
    booking: booking._id, bookedBy: ownerUser._id, attempt: 1,
    idempotencyKey: `captured-assignment-${reference}`, amountPaise: 14900, currency: 'INR',
    pricingConfigVersion: 1, priceComponents: [{ code: 'REKHA_HALF', amountPaise: 14900 }],
    provider: 'razorpay', providerEnvironment: 'test', providerOrderId: `order_${reference}`,
    providerPaymentId: `pay_${reference}`, providerReceipt: `receipt_${reference.slice(0, 26)}`,
    state: 'captured', captureState: 'captured', capturedAmountPaise: 14900, capturedAt: new Date(),
  });
  await withMongoTransaction((session) => appendLedgerJournal({
    journal: { sourceType: 'payment_capture', sourceId: String(payment._id), booking: booking._id, payment: payment._id, amountPaise: payment.capturedAmountPaise, currency: 'INR', state: 'posted' },
    entries: [
      { account: 'RAZORPAY_CLEARING', side: 'debit', amountPaise: payment.capturedAmountPaise },
      { account: 'CUSTOMER_FUNDS_HELD', side: 'credit', amountPaise: payment.capturedAmountPaise },
    ], session,
  }));
  return { booking, payment };
};

const hospitalLocalStartMinutesFromNow = (minutesFromNow) => {
  const target = new Date(Math.ceil((Date.now() + minutesFromNow * 60_000) / 60_000) * 60_000);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: hospital.timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(target).map(({ type, value }) => [type, value]));
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  const slotStart = `${parts.hour}:${parts.minute}`;
  const localAsUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute));
  const offsetMinutes = (localAsUtc - target.getTime()) / 60_000;
  return { date, slotStart, offsetMinutes };
};

const makeCapturedBookingAt = async (minutesFromNow) => {
  const { offsetMinutes, ...localStart } = hospitalLocalStartMinutesFromNow(minutesFromNow);
  const booking = await RekhaBooking.create({
    patient: ownerPatient._id, bookedBy: ownerUser._id, hospital: hospital._id, department: 'Cardiology',
    ...localStart, slotOffsetMinutes: offsetMinutes, durationCode: 'half_day', durationMinutes: 30, status: 'confirmed', capacityReservationState: 'held',
    reservedSlotKeys: [], visitStatus: 'unassigned',
    priceSnapshot: { pricingConfigVersion: 1, components: [{ code: 'REKHA_HALF', amountPaise: 14900 }], totalAmountPaise: 14900, currency: 'INR', refundPolicyVersion: 1 },
  });
  const reference = new mongoose.Types.ObjectId().toString();
  const payment = await RekhaPayment.create({
    booking: booking._id, bookedBy: ownerUser._id, attempt: 1, idempotencyKey: `refund-cancel-${reference}`,
    amountPaise: 14900, currency: 'INR', pricingConfigVersion: 1,
    priceComponents: [{ code: 'REKHA_HALF', amountPaise: 14900 }], provider: 'razorpay', providerEnvironment: 'test',
    providerOrderId: `order_${reference}`, providerPaymentId: `pay_${reference}`, providerReceipt: `receipt_${reference.slice(0, 26)}`,
    state: 'captured', captureState: 'captured', capturedAmountPaise: 14900, capturedAt: new Date(),
  });
  await withMongoTransaction((session) => appendLedgerJournal({
    journal: { sourceType: 'payment_capture', sourceId: String(payment._id), booking: booking._id, payment: payment._id, amountPaise: payment.capturedAmountPaise, currency: 'INR', state: 'posted' },
    entries: [
      { account: 'RAZORPAY_CLEARING', side: 'debit', amountPaise: payment.capturedAmountPaise },
      { account: 'CUSTOMER_FUNDS_HELD', side: 'credit', amountPaise: payment.capturedAmountPaise },
    ], session,
  }));
  return { booking, payment };
};

const makeRefundProvider = ({ initialStatus = 'processed', onCreate = null, fetchStatus = null } = {}) => {
  const byReceipt = new Map();
  const calls = { create: [], fetch: [], list: 0 };
  const provider = {
    createRefund: async (input) => {
      calls.create.push(input);
      if (onCreate) return onCreate({ input, byReceipt, calls });
      const row = { id: `rfnd_${new mongoose.Types.ObjectId()}`, payment_id: input.paymentId, amount: input.amountPaise, currency: 'INR', receipt: input.receipt, status: initialStatus, created_at: Math.floor(Date.now() / 1000) };
      byReceipt.set(input.receipt, row);
      return row;
    },
    listRefunds: async () => { calls.list += 1; return [...byReceipt.values()]; },
    fetchRefund: async ({ paymentId, refundId }) => {
      calls.fetch.push({ paymentId, refundId });
      const row = [...byReceipt.values()].find((refund) => refund.id === refundId);
      if (!row) throw Object.assign(new Error('refund not found'), { response: { status: 404 } });
      if (fetchStatus) row.status = fetchStatus({ row, calls });
      return { ...row };
    },
  };
  return { provider, calls, byReceipt };
};

const makeOfferHelper = async ({ verificationStatus = 'Approved', isActive = true, isOnline = true } = {}) => {
  const reference = new mongoose.Types.ObjectId().toString();
  const user = await User.create({
    firstName: 'Offer', lastName: reference.slice(-6), email: `offer-${reference}@example.test`,
    password: 'IntegrationPass123!', phone: `900000${String(testPhoneSequence++).padStart(4, '0')}`, role: 'Helper', status: verificationStatus, isActive,
  });
  const helper = await Helper.create({ user: user._id, verificationStatus, isOnline });
  return { helper, user };
};

const helperPool = (helpers) => ({
  find(filter) { return Helper.find({ ...filter, user: { $in: helpers.map(({ user }) => user._id) } }); },
  findOne(filter) { return Helper.findOne(filter); },
  updateOne(...args) { return Helper.updateOne(...args); },
});

const assignmentServiceFor = (helpers) => createRekhaAssignmentOfferService({ helperModel: helperPool(helpers) });

test('real MongoDB creates only one active offer under concurrent worker requests and never exposes a meeting code', async () => {
  const helper = await makeOfferHelper();
  const { booking } = await makeCapturedAssignmentBooking();
  const service = assignmentServiceFor([helper]);
  const at = new Date();

  await Promise.allSettled([
    service.advanceBooking({ bookingId: booking._id, requestId: 'offer-worker-a', at }),
    service.advanceBooking({ bookingId: booking._id, requestId: 'offer-worker-b', at }),
  ]);
  await service.advanceBooking({ bookingId: booking._id, requestId: 'offer-worker-retry', at });

  const offers = await RekhaAssignmentOffer.find({ booking: booking._id }).lean();
  const persisted = await RekhaBooking.findById(booking._id).select('+meetingCodeHash +meetingCodeEncrypted').lean();
  assert.equal(offers.length, 1);
  assert.equal(offers[0].state, 'offered');
  assert.equal(offers[0].expiresAt.getTime() - offers[0].offeredAt.getTime(), REKHA_ASSIGNMENT_OFFER_TTL_MS);
  assert.equal(persisted.assignmentOfferCount, 1);
  assert.equal(persisted.meetingCodeHash, null);
  assert.equal(persisted.meetingCodeEncrypted, null);
  assert.equal(await getAuthorizedPatientMeetingCode({ bookingId: booking._id, patientIds: [ownerPatient._id] }), null);
  const helperToken = jwt.sign({ id: helper.user._id.toString(), role: 'Helper' }, process.env.JWT_SECRET);
  const visibleOffers = await fetch(`${helperBaseUrl}/jobs`, { headers: { authorization: `Bearer ${helperToken}` } });
  assert.equal(visibleOffers.status, 200);
  const visibleBody = await visibleOffers.json();
  assert.equal(visibleBody.assignments.length, 1);
  assert.equal(visibleBody.assignments[0]._id.toString(), booking._id.toString());
  assert.equal('patient' in visibleBody.assignments[0], false);
  assert.equal('notes' in visibleBody.assignments[0], false);
  assert.equal('meetingCode' in visibleBody.assignments[0], false);
});

test('real MongoDB offer expiry survives service restart and advances exactly once to a different Helper', async () => {
  const firstHelper = await makeOfferHelper();
  const secondHelper = await makeOfferHelper();
  const { booking } = await makeCapturedAssignmentBooking();
  const originalWorker = assignmentServiceFor([firstHelper]);
  await originalWorker.advanceBooking({ bookingId: booking._id, requestId: 'restart-first-offer' });
  const firstOffer = await RekhaAssignmentOffer.findOne({ booking: booking._id, state: 'offered' }).lean();
  assert.equal(firstOffer.helper.toString(), firstHelper.helper._id.toString());
  const restartedWorker = assignmentServiceFor([firstHelper, secondHelper]);

  await restartedWorker.processDueOffers({ at: firstOffer.expiresAt });
  await restartedWorker.processDueOffers({ at: firstOffer.expiresAt });

  const offers = await RekhaAssignmentOffer.find({ booking: booking._id }).sort({ sequence: 1 }).lean();
  assert.equal(offers.length, 2);
  assert.equal(offers[0].state, 'expired');
  assert.equal(offers[1].state, 'offered');
  assert.notEqual(offers[1].helper.toString(), offers[0].helper.toString());
  assert.equal(offers[1].sequence, 2);
  assert.equal(offers[1].expiresAt.getTime() - offers[1].offeredAt.getTime(), REKHA_ASSIGNMENT_OFFER_TTL_MS);
});

test('real MongoDB does not offer duty to pending or inactive Helpers', async () => {
  const pending = await makeOfferHelper({ verificationStatus: 'Pending' });
  const inactive = await makeOfferHelper({ isActive: false });
  const offline = await makeOfferHelper({ isOnline: false });
  const { booking } = await makeCapturedAssignmentBooking();
  const service = assignmentServiceFor([pending, inactive, offline]);

  const first = await service.advanceBooking({ bookingId: booking._id });
  const later = await service.advanceBooking({ bookingId: booking._id, at: new Date(Date.now() + 60_001) });

  assert.equal(first.waitingForEligibleHelper, true);
  assert.equal(later.waitingForEligibleHelper, true);
  assert.equal(await RekhaAssignmentOffer.countDocuments({ booking: booking._id }), 0);
  assert.equal((await RekhaBooking.findById(booking._id)).assignmentOfferCount, 0);
});

test('real MongoDB broadcasts to eligible online Helpers and only the first acceptance wins', async () => {
  const firstHelper = await makeOfferHelper();
  const secondHelper = await makeOfferHelper();
  const lateHelper = await makeOfferHelper({ isOnline: false });
  const { booking } = await makeCapturedAssignmentBooking();
  const service = assignmentServiceFor([firstHelper, secondHelper, lateHelper]);
  await service.advanceBooking({ bookingId: booking._id, requestId: 'acceptance-race-offer' });
  const activeOffer = await RekhaAssignmentOffer.findOne({ booking: booking._id, state: 'offered' }).lean();
  assert.deepEqual(activeOffer.eligibleHelpers.map(String).sort(), [String(firstHelper.helper._id), String(secondHelper.helper._id)].sort());
  assert.equal((await service.listActiveOffers({ helperId: lateHelper.helper._id })).length, 0);
  await Helper.updateOne({ _id: lateHelper.helper._id }, { $set: { isOnline: true } });
  const lateOffers = await service.listActiveOffers({ helperId: lateHelper.helper._id });
  assert.ok(lateOffers.some((offer) => String(offer._id) === String(booking._id)));
  const targetedHelper = firstHelper;
  const otherHelper = secondHelper;
  for (const candidate of [targetedHelper, otherHelper, lateHelper]) {
    const offers = await service.listActiveOffers({ helperId: candidate.helper._id });
    assert.ok(offers.some((offer) => String(offer._id) === String(booking._id)));
  }
  const beforeAccept = await RekhaBooking.findById(booking._id).select('+meetingCodeHash +meetingCodeEncrypted').lean();
  assert.equal(beforeAccept.meetingCodeHash, null);
  assert.equal(beforeAccept.meetingCodeEncrypted, null);

  const attempts = await Promise.allSettled([
    fetch(`${helperBaseUrl}/jobs/${booking._id}/accept`, {
      method: 'POST', headers: { authorization: `Bearer ${jwt.sign({ id: targetedHelper.user._id.toString(), role: 'Helper' }, process.env.JWT_SECRET)}`, 'x-request-id': 'accept-race-target' },
    }),
    fetch(`${helperBaseUrl}/jobs/${booking._id}/accept`, {
      method: 'POST', headers: { authorization: `Bearer ${jwt.sign({ id: otherHelper.user._id.toString(), role: 'Helper' }, process.env.JWT_SECRET)}`, 'x-request-id': 'accept-race-other' },
    }),
  ]);

  assert.equal(attempts.filter((attempt) => attempt.status === 'fulfilled').length, 2);
  const responseCodes = await Promise.all(attempts.map(async (attempt) => attempt.value.status));
  assert.deepEqual(responseCodes.sort(), [200, 409]);
  const accepted = await RekhaBooking.findById(booking._id).select('+meetingCodeHash +meetingCodeEncrypted').lean();
  assert.equal(accepted.assignmentState, 'assigned');
  assert.equal(accepted.visitStatus, 'assigned');
  const winner = attempts.findIndex((attempt) => attempt.value.status === 200);
  assert.equal(accepted.helper.toString(), [targetedHelper, otherHelper][winner].helper._id.toString());
  for (const candidate of [targetedHelper, otherHelper, lateHelper]) {
    const offers = await service.listActiveOffers({ helperId: candidate.helper._id });
    assert.ok(!offers.some((offer) => String(offer._id) === String(booking._id)));
  }
  assert.match(accepted.meetingCodeHash, /^[a-f0-9]{64}$/);
  assert.ok(accepted.meetingCodeEncrypted);
  assert.equal(await VisitStep.countDocuments({ booking: booking._id, step: 'assigned' }), 1);
  assert.equal((await RekhaAssignmentOffer.findOne({ booking: booking._id })).state, 'accepted');
  assert.match((await getAuthorizedPatientMeetingCode({ bookingId: booking._id, patientIds: [ownerPatient._id] })).meetingCode, /^\d{4}$/);
});

test('real MongoDB preserves other helpers after a decline and refunds an unassigned booking at visit start', async () => {
  const helpers = [await makeOfferHelper(), await makeOfferHelper(), await makeOfferHelper()];
  const { booking, payment } = await makeCapturedAssignmentBooking();
  const service = assignmentServiceFor(helpers);
  await service.advanceBooking({ bookingId: booking._id, requestId: 'exhaustion-first' });
  const offer = await RekhaAssignmentOffer.findOne({ booking: booking._id, state: 'offered' }).lean();
  assert.equal(offer.eligibleHelpers.length, 3);
  for (const candidate of helpers) {
    await service.declineOffer({ bookingId: booking._id, helperId: candidate.helper._id, actorUserId: candidate.user._id, offerId: offer._id });
    const remaining = await service.listActiveOffers({ helperId: candidate.helper._id });
    assert.ok(!remaining.some((row) => String(row._id) === String(booking._id)));
    const pending = await RekhaBooking.findById(booking._id).lean();
    if (candidate !== helpers[helpers.length - 1]) assert.equal(pending.assignmentState, 'offered');
  }
  // At visit start, no accepted offer means an audited full refund.
  const startsAt = new Date(Date.parse(booking.date + 'T' + booking.slotStart + ':00Z') - booking.slotOffsetMinutes * 60000);
  await service.advanceBooking({ bookingId: booking._id, at: startsAt });

  const exhausted = await RekhaBooking.findById(booking._id).lean();
  assert.equal(exhausted.status, 'unfulfilled');
  assert.equal(exhausted.assignmentState, 'unfulfilled');
  assert.equal(exhausted.capacityReservationState, 'releasing');
  assert.equal(await RekhaAssignmentOffer.countDocuments({ booking: booking._id }), 1);
  const alert = await RekhaOperationsAlert.findOne({ booking: booking._id }).lean();
  assert.equal(alert.offerCount, 1);
  const refund = await RefundOperation.findOne({ payment: payment._id }).lean();
  assert.equal(refund.reason, 'paid_unfulfilled');
  assert.equal(refund.amountPaise, payment.capturedAmountPaise);
  assert.equal(refund.state, 'queued');
  assert.ok(refund.determinationAuditEventId);
  assert.equal(await RekhaPaymentAuditEvent.countDocuments({ payment: payment._id, action: 'ASSIGNMENT_EXHAUSTED_REFUND_DETERMINED' }), 1);

  const adminResponse = { statusCode: 200, body: null, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
  await listAdminRekhaBookings({}, adminResponse);
  const adminBooking = adminResponse.body.bookings.find((item) => item._id.toString() === booking._id.toString());
  assert.equal(adminBooking.assignmentOffers.length, 1);
  assert.equal(adminBooking.assignmentAlert.offerCount, 1);
  const { provider } = makeRefundProvider();
  const refundWorker = createRekhaRefundService({ providerFactory: () => provider, readiness: async () => true });
  assert.equal((await refundWorker.processOne({ operationId: refund._id })).completed, true);
  assert.equal((await RefundOperation.findById(refund._id)).state, 'succeeded');
});

test('real MongoDB idempotent Rekha order uses only the immutable booking snapshot', async () => {
  const booking = await makePayableBooking();
  let providerOrderCalls = 0;
  const service = makePaymentService({ onOrder: () => { providerOrderCalls += 1; } });
  const input = { bookingId: booking._id, userId: ownerUser._id, idempotencyKey: `payment-order-${new mongoose.Types.ObjectId()}` };
  const competing = await Promise.allSettled([service.createOrder(input), service.createOrder(input)]);
  const successful = competing.filter((item) => item.status === 'fulfilled');
  const conflicts = competing.filter((item) => item.status === 'rejected');
  assert.ok(successful.length >= 1, 'at least one concurrent idempotent request must receive the order');
  assert.ok(conflicts.every(({ reason }) => reason.status === 409
    && ['PAYMENT_ORDER_RECONCILIATION_REQUIRED', 'PAYMENT_ORDER_IN_PROGRESS', 'PAYMENT_ATTEMPT_EXISTS'].includes(reason.code)),
  'a request that overlaps order creation may only receive a retryable conflict');

  // A duplicate can reach the service after the winning request has persisted the
  // provider order and correctly receive the same order. Assert one business
  // payment/order below, rather than requiring one successful HTTP response.
  const first = successful[0].value;
  assert.ok(successful.every(({ value }) => value.payment._id.toString() === first.payment._id.toString()
    && value.order.id === first.order.id
    && value.order.amount === first.order.amount
    && value.order.currency === first.order.currency));
  const duplicate = await service.createOrder(input);
  assert.equal(first.order.amount, 14900);
  assert.equal(duplicate.order.amount, 14900);
  assert.equal(duplicate.payment._id.toString(), first.payment._id.toString());
  assert.equal(await RekhaPayment.countDocuments({ booking: booking._id }), 1);
  assert.equal(providerOrderCalls, 1);
  assert.equal((await RekhaBooking.findById(booking._id).select('+paymentOrderReference')).paymentOrderReference, String(first.payment._id));
  await assert.rejects(service.createOrder({ ...input, userId: familyUser._id }), { status: 404 });
});

test('real MongoDB captured payment confirms once and posts exactly two balanced ledger lines', async () => {
  const booking = await makePayableBooking();
  const service = makePaymentService();
  const created = await service.createOrder({ bookingId: booking._id, userId: ownerUser._id, idempotencyKey: `capture-${new mongoose.Types.ObjectId()}` });
  const paymentId = `pay_rekha_callback_${new mongoose.Types.ObjectId()}`;
  const providerPayment = { id: paymentId, order_id: created.order.id, amount: 14900, currency: 'INR', status: 'captured' };
  const fetchedService = createRekhaPaymentService({
    providerFactory: () => ({ payments: { fetch: async () => providerPayment } }), environmentFactory: () => 'test', readiness: async () => true, paymentSignatureVerifier: () => true,
  });
  await fetchedService.verifyAndProcessPayment({ bookingId: booking._id, userId: ownerUser._id, orderId: created.order.id, paymentId, signature: 'verified-by-unit-double' });
  await fetchedService.verifyAndProcessPayment({ bookingId: booking._id, userId: ownerUser._id, orderId: created.order.id, paymentId, signature: 'verified-by-unit-double' });
  const payment = await RekhaPayment.findById(created.payment._id);
  assert.equal(payment.captureState, 'captured');
  assert.equal(payment.capturedAmountPaise, 14900);
  const capturedBooking = await RekhaBooking.findById(booking._id);
  assert.equal(capturedBooking.status, 'confirmed');
  assert.equal(capturedBooking.assignmentState, 'pending');
  assert.equal(capturedBooking.assignmentOfferCount, 0);
  assert.ok(capturedBooking.assignmentNextActionAt);
  const journal = await LedgerJournal.findOne({ sourceType: 'payment_capture', sourceId: String(payment._id) });
  const lines = await LedgerEntry.find({ journal: journal._id }).lean();
  assert.equal(lines.length, 2);
  assert.equal(lines.find((line) => line.side === 'debit').account, 'RAZORPAY_CLEARING');
  assert.equal(lines.find((line) => line.side === 'credit').account, 'CUSTOMER_FUNDS_HELD');
  assert.equal(lines.reduce((sum, line) => sum + (line.side === 'debit' ? line.amountPaise : 0), 0), 14900);
  assert.equal(lines.reduce((sum, line) => sum + (line.side === 'credit' ? line.amountPaise : 0), 0), 14900);
  assert.equal(await LedgerJournal.countDocuments({ sourceType: 'payment_capture', sourceId: String(payment._id) }), 1);
});

test('real MongoDB permits a later captured attempt after a failed payment attempt on the same order', async () => {
  const booking = await makePayableBooking();
  const order = await makePaymentService().createOrder({ bookingId: booking._id, userId: ownerUser._id, idempotencyKey: `retry-${new mongoose.Types.ObjectId()}` });
  let authoritative = { id: 'pay_failed_attempt', order_id: order.order.id, amount: 14900, currency: 'INR', status: 'failed' };
  const service = createRekhaPaymentService({ providerFactory: () => ({ payments: { fetch: async () => authoritative } }), environmentFactory: () => 'test', readiness: async () => true, paymentSignatureVerifier: () => true });
  await service.verifyAndProcessPayment({ bookingId: booking._id, userId: ownerUser._id, orderId: order.order.id, paymentId: authoritative.id, signature: 'valid' });
  assert.equal((await RekhaPayment.findById(order.payment._id)).captureState, 'failed');
  authoritative = { id: 'pay_successful_attempt', order_id: order.order.id, amount: 14900, currency: 'INR', status: 'captured' };
  await service.verifyAndProcessPayment({ bookingId: booking._id, userId: ownerUser._id, orderId: order.order.id, paymentId: authoritative.id, signature: 'valid' });
  assert.equal((await RekhaPayment.findById(order.payment._id)).providerPaymentId, 'pay_successful_attempt');
  assert.equal((await RekhaBooking.findById(booking._id)).status, 'confirmed');
});

test('payment verification rejects invalid signatures, provider ID/order mismatches, amount, currency and another owner', async () => {
  const booking = await makePayableBooking();
  const order = await makePaymentService().createOrder({ bookingId: booking._id, userId: ownerUser._id, idempotencyKey: `verify-reject-${new mongoose.Types.ObjectId()}` });
  const paymentId = 'pay_verify_negative';
  let fetchCount = 0;
  const invalidSignatureService = createRekhaPaymentService({
    providerFactory: () => ({ payments: { fetch: async () => { fetchCount += 1; throw new Error('must not fetch'); } } }),
    environmentFactory: () => 'test', readiness: async () => true, paymentSignatureVerifier: () => false,
  });
  await assert.rejects(invalidSignatureService.verifyAndProcessPayment({ bookingId: booking._id, userId: ownerUser._id, orderId: order.order.id, paymentId, signature: 'invalid' }), { code: 'PAYMENT_SIGNATURE_INVALID' });
  assert.equal(fetchCount, 0);
  for (const mismatch of [
    { id: 'pay_other', order_id: order.order.id, amount: 14900, currency: 'INR' },
    { id: paymentId, order_id: 'order_other', amount: 14900, currency: 'INR' },
    { id: paymentId, order_id: order.order.id, amount: 14901, currency: 'INR' },
    { id: paymentId, order_id: order.order.id, amount: 14900, currency: 'USD' },
  ]) {
    const service = createRekhaPaymentService({ providerFactory: () => ({ payments: { fetch: async () => ({ ...mismatch, status: 'captured' }) } }), environmentFactory: () => 'test', readiness: async () => true, paymentSignatureVerifier: () => true });
    await assert.rejects(service.verifyAndProcessPayment({ bookingId: booking._id, userId: ownerUser._id, orderId: order.order.id, paymentId, signature: 'valid' }), { code: 'PAYMENT_PROVIDER_DETAILS_MISMATCH' });
  }
  const statusService = createRekhaPaymentService({ readiness: async () => true });
  await assert.rejects(statusService.getPaymentStatus({ bookingId: booking._id, userId: familyUser._id }), { status: 404 });
  assert.equal((await RekhaPayment.findById(order.payment._id)).captureState, 'pending');
  assert.equal((await RekhaBooking.findById(booking._id)).status, 'pending_payment');
});

test('real MongoDB webhook inbox deduplicates delivery and out-of-order events use provider state', async () => {
  const booking = await makePayableBooking();
  const orderService = makePaymentService();
  const created = await orderService.createOrder({ bookingId: booking._id, userId: ownerUser._id, idempotencyKey: `webhook-${new mongoose.Types.ObjectId()}` });
  const paymentId = `pay_rekha_webhook_${new mongoose.Types.ObjectId()}`;
  const providerPayment = { id: paymentId, order_id: created.order.id, amount: 14900, currency: 'INR', status: 'captured' };
  const service = createRekhaPaymentService({ providerFactory: () => ({ payments: { fetch: async () => providerPayment } }), environmentFactory: () => 'test', readiness: async () => true, webhookSignatureVerifier: () => true });
  const send = async (eventId, eventType = 'payment.captured', amount = 14900, currency = 'INR') => {
    const rawBody = Buffer.from(JSON.stringify({ event: eventType, payload: { payment: { entity: { id: paymentId, order_id: created.order.id, amount, currency, status: eventType.split('.')[1] } } } }));
    return service.receiveWebhook({ rawBody, signature: 'valid', eventId, eventType });
  };
  const eventId = `evt-concurrent-${new mongoose.Types.ObjectId()}`;
  await Promise.all([send(eventId), send(eventId)]);
  const duplicate = await send(eventId);
  assert.equal(duplicate.processed, true);
  await send(`evt-delayed-${new mongoose.Types.ObjectId()}`, 'payment.failed');
  assert.equal((await RekhaPayment.findById(created.payment._id)).captureState, 'captured');
  assert.equal(await LedgerJournal.countDocuments({ sourceType: 'payment_capture', sourceId: String(created.payment._id) }), 1);
  await send(`evt-wrong-amount-${new mongoose.Types.ObjectId()}`, 'payment.captured', 14901);
  assert.equal((await WebhookEvent.findOne({ eventId: { $regex: 'evt-wrong-amount-' } })).processingState, 'dead_letter');
  await send(`evt-wrong-currency-${new mongoose.Types.ObjectId()}`, 'payment.captured', 14900, 'USD');
  assert.equal((await WebhookEvent.findOne({ eventId: { $regex: 'evt-wrong-currency-' } })).processingState, 'dead_letter');
});

test('real MongoDB late capture queues audited full refund without confirming booking', async () => {
  const booking = await makePayableBooking({ status: 'cancelled', expiresAt: null });
  const service = makePaymentService();
  const created = await service.createOrder({ bookingId: booking._id, userId: ownerUser._id, idempotencyKey: `late-${new mongoose.Types.ObjectId()}` }).catch((error) => error);
  // Terminal bookings correctly cannot receive new orders; create an order while eligible, then cancel.
  assert.equal(created.status, 409);
  const liveBooking = await makePayableBooking();
  const order = await service.createOrder({ bookingId: liveBooking._id, userId: ownerUser._id, idempotencyKey: `late-capture-${new mongoose.Types.ObjectId()}` });
  await RekhaBooking.updateOne({ _id: liveBooking._id }, { $set: { status: 'cancelled', capacityReservationState: 'released', expiresAt: null } });
  const paymentId = `pay_late_${new mongoose.Types.ObjectId()}`;
  await service.processAuthoritativePayment({ payment: order.payment, providerPayment: { id: paymentId, order_id: order.order.id, amount: 14900, currency: 'INR', status: 'captured' }, requestId: 'integration-late-capture' });
  const payment = await RekhaPayment.findById(order.payment._id);
  assert.equal(payment.captureState, 'captured');
  assert.equal((await RekhaBooking.findById(liveBooking._id)).status, 'cancelled');
  const refund = await RefundOperation.findOne({ payment: payment._id });
  assert.equal(refund.reason, 'paid_unfulfilled');
  assert.equal(refund.amountPaise, 14900);
  assert.equal(refund.state, 'queued');
  assert.ok(await RekhaPaymentAuditEvent.findById(refund.determinationAuditEventId));
  assert.equal(await LedgerJournal.countDocuments({ sourceType: 'payment_capture', sourceId: String(payment._id) }), 1);
  const { provider } = makeRefundProvider();
  const refundWorker = createRekhaRefundService({ providerFactory: () => provider, readiness: async () => true });
  assert.equal((await refundWorker.processOne({ operationId: refund._id })).completed, true);
  assert.equal((await RekhaPayment.findById(payment._id)).state, 'refunded');
});

test('real MongoDB capture transaction rolls back payment, booking and ledger on entry failure', async () => {
  const booking = await makePayableBooking();
  const brokenEntries = { create: async () => { throw new Error('simulated ledger entry insert failure'); } };
  const service = makePaymentService({ entryModel: brokenEntries });
  const order = await service.createOrder({ bookingId: booking._id, userId: ownerUser._id, idempotencyKey: `rollback-capture-${new mongoose.Types.ObjectId()}` });
  const paymentId = `pay_rollback_${new mongoose.Types.ObjectId()}`;
  await assert.rejects(service.processAuthoritativePayment({ payment: order.payment, providerPayment: { id: paymentId, order_id: order.order.id, amount: 14900, currency: 'INR', status: 'captured' }, requestId: 'integration-rollback' }), /simulated ledger entry insert failure/);
  const payment = await RekhaPayment.findById(order.payment._id);
  assert.equal(payment.captureState, 'pending');
  assert.equal((await RekhaBooking.findById(booking._id)).status, 'pending_payment');
  assert.equal(await LedgerJournal.countDocuments({ sourceType: 'payment_capture', sourceId: String(payment._id) }), 0);
});

test('real MongoDB preflight detects duplicate ledger identities and index conflicts without writes', async () => {
  const preflightDb = mongoose.connection.getClient().db(`rekha_preflight_${new mongoose.Types.ObjectId().toString()}`);
  try {
    const journals = preflightDb.collection('ledgerjournals');
    await journals.insertMany([
      { sourceKey: 'arbitrary-a', sourceType: 'allocation', sourceId: 'same-event', amountPaise: 100, currency: 'INR', lineCount: 2, state: 'posted' },
      { sourceKey: 'arbitrary-b', sourceType: 'allocation', sourceId: 'same-event', amountPaise: 100, currency: 'INR', lineCount: 2, state: 'posted' },
    ]);
    await journals.createIndex({ sourceId: 1 }, { name: 'uq_ledger_journal_business_event' });
    const pricing = preflightDb.collection('pricingconfigs');
    await pricing.insertOne({ version: 1, pricesPaise: { REKHA_HALF: 0, REKHA_FULL: 24900, REKHA_EXTRA_30: 4000 }, currency: 'INR', refundPolicy: { version: 1, cancellationAtLeastSixHoursPercent: 100, cancellationInsideSixHoursPercent: 50, helperNoShowPercent: 100, paidUnfulfilledPercent: 100 } });
    const pricingIndexesBefore = await pricing.indexes();
    const indexesBefore = await journals.indexes();
    const countBefore = await journals.countDocuments();
    const report = await inspectExistingPaymentFoundation({ db: preflightDb });
    assert.equal(report.ok, false);
    assert.ok(report.issues.some((issue) => issue.code === 'duplicate_ledger_business_event'));
    assert.ok(report.issues.some((issue) => issue.code === 'index_conflict_uq_ledger_journal_business_event'));
    assert.ok(report.issues.some((issue) => issue.code === 'invalid_pricing_config'));
    assert.equal(await journals.countDocuments(), countBefore);
    assert.deepEqual(await journals.indexes(), indexesBefore);
    assert.equal(await pricing.countDocuments(), 1);
    assert.deepEqual(await pricing.indexes(), pricingIndexesBefore);
    await assert.rejects(migrateRekhaPaymentFoundation({ db: preflightDb }), { code: 'PAYMENT_MIGRATION_PREFLIGHT_FAILED' });
    assert.deepEqual((await preflightDb.listCollections({}, { nameOnly: true }).toArray()).map((collection) => collection.name).sort(), ['ledgerjournals', 'pricingconfigs']);
    assert.equal(await journals.countDocuments(), countBefore);
    assert.deepEqual(await journals.indexes(), indexesBefore);
  } finally {
    await preflightDb.dropDatabase();
  }
});

test('real MongoDB migration rerun preserves financial and pricing history', async () => {
  const pricingCountBefore = await PricingConfig.countDocuments();
  const auditCountBefore = await PricingAuditEvent.countDocuments();
  const journalCountBefore = await LedgerJournal.countDocuments();
  const entryCountBefore = await LedgerEntry.countDocuments();
  const migration = await migrateRekhaPaymentFoundation({ db: mongoose.connection.db });
  assert.equal(migration.indexesInstalled, REQUIRED_PAYMENT_INDEXES.length);
  assert.equal(await PricingConfig.countDocuments(), pricingCountBefore);
  assert.equal(await PricingAuditEvent.countDocuments(), auditCountBefore);
  assert.equal(await LedgerJournal.countDocuments(), journalCountBefore);
  assert.equal(await LedgerEntry.countDocuments(), entryCountBefore);
});

test('payment index readiness fails closed when a required production index is missing', async () => {
  const index = await WebhookEvent.collection.indexes().then((entries) => entries.find((entry) => entry.name === 'uq_webhook_provider_environment_event'));
  assert.ok(index);
  await WebhookEvent.collection.dropIndex(index.name);
  resetPaymentReadinessCache();
  await assert.rejects(assertPaymentInfrastructureReady({ force: true }), { code: 'PAYMENT_INDEXES_MISSING' });
  await WebhookEvent.collection.createIndex({ provider: 1, providerEnvironment: 1, eventId: 1 }, { unique: true, name: 'uq_webhook_provider_environment_event' });
  resetPaymentReadinessCache();
  assert.equal(await assertPaymentInfrastructureReady({ force: true }), true);
});

test('real MongoDB rejects operational edits during active bookings and atomically stores the audit outbox with accepted edits', async () => {
  const booking = await RekhaBooking.create({ patient: new mongoose.Types.ObjectId(), bookedBy: new mongoose.Types.ObjectId(), hospital: hospital._id, department: 'Cardiology', date: '2026-11-09', slotStart: '09:00', durationCode: 'half_day', durationMinutes: 30, status: 'confirmed', capacityReservationState: 'held', reservedSlotKeys: [] });
  const response = () => ({ statusCode: 200, body: null, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } });
  const blocked = response();
  await updateHospital({ params: { hospitalId: hospital._id.toString() }, body: { bookingConfig: { ...(hospital.bookingConfig.toObject?.() ?? hospital.bookingConfig), defaultSlotCapacity: 3 } }, user: { _id: new mongoose.Types.ObjectId() }, headers: { 'x-request-id': 'config-blocked-1' } }, blocked);
  assert.equal(blocked.statusCode, 409);
  await RekhaBooking.deleteOne({ _id: booking._id });
  const reservationId = new mongoose.Types.ObjectId();
  await Hospital.updateOne({ _id: hospital._id }, { $push: { bookingReservations: { bookingId: reservationId, leaseUntil: new Date(Date.now() + 60_000) } } });
  const fenced = response();
  await updateHospital({ params: { hospitalId: hospital._id.toString() }, body: { bookingConfig: { ...(hospital.bookingConfig.toObject?.() ?? hospital.bookingConfig), defaultSlotCapacity: 3 } }, user: { _id: new mongoose.Types.ObjectId() }, headers: { 'x-request-id': 'config-fenced-1' } }, fenced);
  assert.equal(fenced.statusCode, 409);
  await Hospital.updateOne({ _id: hospital._id }, { $pull: { bookingReservations: { bookingId: reservationId } } });

  const accepted = response();
  await updateHospital({ params: { hospitalId: hospital._id.toString() }, body: { name: 'Integration Hospital Updated' }, user: { _id: new mongoose.Types.ObjectId() }, headers: { 'x-request-id': 'config-audit-1' } }, accepted);
  assert.equal(accepted.statusCode, 200);
  const persisted = await Hospital.findById(hospital._id).select('+auditOutbox');
  assert.equal(persisted.name, 'Integration Hospital Updated');
  assert.equal(persisted.auditOutbox.at(-1).requestId, 'config-audit-1');
  assert.equal(await relayHospitalAuditOutbox(), 1);
});

test('real MongoDB atomically assigns, verifies the Patient-only code, audits visit steps, and enforces lifecycle order', async () => {
  const helperUser = await User.create({ firstName: 'Visit', lastName: 'Helper', email: 'visit-helper-it@example.test', password: 'IntegrationPass123!', phone: '9000000010', role: 'Helper', status: 'Approved' });
  const helper = await Helper.create({ user: helperUser._id, verificationStatus: 'Approved' });
  const booking = await RekhaBooking.create({
    patient: ownerPatient._id, bookedBy: ownerUser._id, hospital: hospital._id, department: 'Cardiology',
    date: hospitalDateOffset(5), slotStart: '09:00', slotOffsetMinutes: 0, durationCode: 'half_day', durationMinutes: 30,
    status: 'confirmed', capacityReservationState: 'held', reservedSlotKeys: [], visitStatus: 'unassigned',
  });

  await acceptConfirmedBooking({ bookingId: booking._id, helperId: helper._id, actorUserId: helperUser._id, requestId: 'visit-accept-it' });
  const stored = await RekhaBooking.findById(booking._id).select('+meetingCodeHash +meetingCodeEncrypted +meetingCodeAttempts').lean();
  assert.equal(stored.visitStatus, 'assigned');
  assert.equal(stored.helper.toString(), helper._id.toString());
  assert.match(stored.meetingCodeHash, /^[a-f0-9]{64}$/);
  assert.ok(stored.meetingCodeEncrypted);
  assert.equal(stored.meetingCode, undefined, 'plaintext code is never stored');
  const patientCode = await getAuthorizedPatientMeetingCode({ bookingId: booking._id, patientIds: [ownerPatient._id] });
  assert.match(patientCode.meetingCode, /^\d{4}$/);
  assert.equal(verifyMeetingCode(patientCode.meetingCode, stored.meetingCodeHash), true);
  assert.equal(await getAuthorizedPatientMeetingCode({ bookingId: booking._id, patientIds: [familyPatient._id] }), null);
  const ungrantedFamilyCodeResponse = await fetch(`${baseUrl}/bookings/${booking._id}/meeting-code`, { headers: { authorization: `Bearer ${familyToken}` } });
  assert.equal(ungrantedFamilyCodeResponse.status, 404);
  const meetingFamilyUser = await User.create({ firstName: 'Meeting', lastName: 'Family', email: 'meeting-family-it@example.test', password: 'IntegrationPass123!', phone: '9000000011', role: 'Patient' });
  const meetingFamilyPatient = await Patient.create({ user: meetingFamilyUser._id });
  const familyGrant = await PatientFamilyAccess.create({ patient: ownerPatient._id, ownerUser: ownerUser._id, familyUser: meetingFamilyUser._id, canBook: false, canTrack: true });
  const meetingFamilyToken = jwt.sign({ id: meetingFamilyUser._id.toString(), role: 'Patient' }, process.env.JWT_SECRET);
  const authorizedFamilyPatientIds = await getAuthorizedPatientIds({ userId: meetingFamilyUser._id, permission: 'canTrack' });
  assert.ok(authorizedFamilyPatientIds.some((id) => id.toString() === ownerPatient._id.toString()));
  const familyCode = await getAuthorizedPatientMeetingCode({ bookingId: booking._id, patientIds: authorizedFamilyPatientIds });
  assert.equal(familyCode.meetingCode, patientCode.meetingCode);
  assert.ok(meetingFamilyPatient);

  const patientCodeResponse = await fetch(`${baseUrl}/bookings/${booking._id}/meeting-code`, { headers: { authorization: `Bearer ${ownerToken}` } });
  assert.equal(patientCodeResponse.status, 200);
  assert.equal((await patientCodeResponse.json()).meetingCode, patientCode.meetingCode);
  const familyCodeResponse = await fetch(`${baseUrl}/bookings/${booking._id}/meeting-code`, { headers: { authorization: `Bearer ${meetingFamilyToken}` } });
  assert.equal(familyCodeResponse.status, 200);
  assert.equal((await familyCodeResponse.json()).meetingCode, patientCode.meetingCode);
  const helperToken = jwt.sign({ id: helperUser._id.toString(), role: 'Helper' }, process.env.JWT_SECRET);
  const helperCodeResponse = await fetch(`${baseUrl}/bookings/${booking._id}/meeting-code`, { headers: { authorization: `Bearer ${helperToken}` } });
  assert.equal(helperCodeResponse.status, 403);
  const adminCodeResponse = await fetch(`${baseUrl}/bookings/${booking._id}/meeting-code`, { headers: { authorization: `Bearer ${adminToken}` } });
  assert.equal(adminCodeResponse.status, 403);

  await assert.rejects(verifyCodeAndCheckIn({ bookingId: booking._id, helperId: new mongoose.Types.ObjectId(), actorUserId: helperUser._id, code: patientCode.meetingCode }), { code: 'REKHA_VISIT_CONFLICT' });
  const helperHeaders = { authorization: `Bearer ${helperToken}`, 'content-type': 'application/json' };
  const checkInResponse = await fetch(`${helperBaseUrl}/jobs/${booking._id}/meeting-code`, { method: 'POST', headers: { ...helperHeaders, 'x-request-id': 'visit-checkin-it' }, body: JSON.stringify({ code: patientCode.meetingCode }) });
  const checkInBody = await checkInResponse.json();
  assert.equal(checkInResponse.status, 200, JSON.stringify(checkInBody));
  assert.equal(checkInBody.visitStatus, 'checked_in');
  const startedResponse = await fetch(`${helperBaseUrl}/jobs/${booking._id}/visit-status`, { method: 'POST', headers: { ...helperHeaders, 'x-request-id': 'visit-start-it' }, body: JSON.stringify({ status: 'in_progress' }) });
  assert.equal(startedResponse.status, 200);
  const completedResponse = await fetch(`${helperBaseUrl}/jobs/${booking._id}/visit-status`, { method: 'POST', headers: { ...helperHeaders, 'x-request-id': 'visit-complete-it' }, body: JSON.stringify({ status: 'completed' }) });
  assert.equal(completedResponse.status, 200);
  const repeatedCompletion = await fetch(`${helperBaseUrl}/jobs/${booking._id}/visit-status`, { method: 'POST', headers: helperHeaders, body: JSON.stringify({ status: 'completed' }) });
  assert.equal(repeatedCompletion.status, 409);
  assert.equal((await RekhaBooking.findById(booking._id)).visitStatus, 'completed');
  const events = await VisitStep.find({ booking: booking._id }).sort({ occurredAt: 1 }).lean();
  assert.deepEqual(events.map((event) => event.step), ['assigned', 'checked_in', 'in_progress', 'completed']);
  assert.ok(events.every((event) => event.actorUser.toString() === helperUser._id.toString() && event.requestId));
  await PatientFamilyAccess.deleteOne({ _id: familyGrant._id });

  const lockedBooking = await RekhaBooking.create({
    patient: ownerPatient._id, bookedBy: ownerUser._id, hospital: hospital._id, department: 'Cardiology',
    date: hospitalDateOffset(6), slotStart: '09:00', slotOffsetMinutes: 0, durationCode: 'half_day', durationMinutes: 30,
    status: 'confirmed', capacityReservationState: 'held', reservedSlotKeys: [], visitStatus: 'unassigned',
  });
  await acceptConfirmedBooking({ bookingId: lockedBooking._id, helperId: helper._id, actorUserId: helperUser._id, requestId: 'visit-lock-accept-it' });
  const secondCode = await getAuthorizedPatientMeetingCode({ bookingId: lockedBooking._id, patientIds: [ownerPatient._id] });
  const wrongCode = secondCode.meetingCode === '0000' ? '0001' : '0000';
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const result = await verifyCodeAndCheckIn({ bookingId: lockedBooking._id, helperId: helper._id, actorUserId: helperUser._id, code: wrongCode });
    assert.equal(result.locked, attempt === 4);
  }
  await assert.rejects(verifyCodeAndCheckIn({ bookingId: lockedBooking._id, helperId: helper._id, actorUserId: helperUser._id, code: secondCode.meetingCode }), { code: 'MEETING_CODE_LOCKED' });
  const locked = await RekhaBooking.findById(lockedBooking._id).select('+meetingCodeAttempts +meetingCodeLockedAt').lean();
  assert.equal(locked.meetingCodeAttempts, 5);
  assert.ok(locked.meetingCodeLockedAt);
});

const makePaidUnfulfilledRefund = async ({ booking, payment, amountPaise = payment.capturedAmountPaise, idempotencyKey = `paid-unfulfilled-${payment._id}` }) => {
  const [determination] = await RekhaPaymentAuditEvent.create([{
    payment: payment._id, booking: booking._id, action: 'LATE_CAPTURE_REFUND_DETERMINED',
    sourceEventId: null, requestId: `refund-test:${payment._id}`, bookingStateAtDetermination: 'expired',
    amountPaise, occurredAt: new Date(),
  }]);
  return RefundOperation.create({
    payment: payment._id, booking: booking._id, idempotencyKey, amountPaise, currency: 'INR',
    policyVersion: booking.priceSnapshot.refundPolicyVersion, reason: 'paid_unfulfilled',
    determinationAuditEventId: determination._id, state: 'queued',
  });
};

test('real MongoDB executes a late-capture or assignment-exhaustion full refund exactly once with a balanced two-line journal', async () => {
  const { booking, payment } = await makeCapturedAssignmentBooking();
  const operation = await makePaidUnfulfilledRefund({ booking, payment });
  const { provider, calls } = makeRefundProvider();
  const service = createRekhaRefundService({ providerFactory: () => provider, readiness: async () => true });

  const first = await service.processOne({ operationId: operation._id });
  const duplicate = await service.processOne({ operationId: operation._id });
  assert.equal(first.completed, true);
  assert.equal(duplicate.claimed, false);
  assert.equal(calls.create.length, 1);
  assert.match(calls.create[0].idempotencyKey, /^rkref-[a-f\d]{24}$/);
  assert.equal(calls.fetch.length, 1, 'worker must fetch the authoritative provider refund state');

  const savedOperation = await RefundOperation.findById(operation._id).lean();
  const savedPayment = await RekhaPayment.findById(payment._id).lean();
  const journal = await LedgerJournal.findOne({ sourceType: 'refund', sourceId: String(operation._id) }).lean();
  const entries = await LedgerEntry.find({ journal: journal._id }).sort({ lineNumber: 1 }).lean();
  assert.equal(savedOperation.state, 'succeeded');
  assert.equal(savedOperation.providerRefundStatus, 'processed');
  assert.ok(savedOperation.providerRefundCreatedAt);
  assert.equal(savedPayment.refundedAmountPaise, payment.capturedAmountPaise);
  assert.equal(savedPayment.refundReservedAmountPaise, 0);
  assert.equal(savedPayment.state, 'refunded');
  assert.equal(journal.amountPaise, payment.capturedAmountPaise);
  assert.equal(entries.length, 2);
  assert.deepEqual(entries.map(({ account, side, amountPaise }) => ({ account, side, amountPaise })), [
    { account: 'CUSTOMER_FUNDS_HELD', side: 'debit', amountPaise: payment.capturedAmountPaise },
    { account: 'RAZORPAY_CLEARING', side: 'credit', amountPaise: payment.capturedAmountPaise },
  ]);
  assert.equal(await RefundAuditEvent.countDocuments({ refundOperation: operation._id, action: 'COMPLETED' }), 1);
  await assert.rejects(RefundOperation.create({
    payment: payment._id, booking: booking._id, idempotencyKey: 'second-full-refund-different-key',
    amountPaise: payment.capturedAmountPaise, currency: 'INR', policyVersion: 1, reason: 'paid_unfulfilled',
    determinationAuditEventId: new mongoose.Types.ObjectId(),
  }), (error) => error.code === 11000);

  const adminResponse = { statusCode: 200, body: null, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
  await listAdminRekhaRefunds({}, adminResponse);
  assert.equal(adminResponse.statusCode, 200);
  assert.ok(adminResponse.body.refunds.some((refund) => refund._id.toString() === operation._id.toString() && refund.state === 'succeeded'));
  assert.equal((await getMissingPaymentIndexes()).length, 0);
});

test('real MongoDB applies the 50 percent cancellation policy from the booking snapshot and creates an audited refund', async () => {
  const { booking, payment } = await makeCapturedBookingAt(120);
  const { provider } = makeRefundProvider();
  const service = createRekhaRefundService({ providerFactory: () => provider, readiness: () => assertPaymentInfrastructureReady() });
  const cancelled = await service.cancelBooking({ bookingId: booking._id, patientIds: [ownerPatient._id], requestId: 'refund-cancel-half-it' });
  assert.equal(cancelled.status, 'cancelled');
  const operation = await RefundOperation.findOne({ payment: payment._id }).lean();
  assert.equal(operation.reason, 'cancellation_late');
  assert.equal(operation.amountPaise, Math.floor(payment.capturedAmountPaise / 2));
  assert.equal(operation.policyVersion, booking.priceSnapshot.refundPolicyVersion);
  assert.ok(operation.determinationAuditEventId);
  await service.processOne({ operationId: operation._id });
  const savedPayment = await RekhaPayment.findById(payment._id).lean();
  assert.equal(savedPayment.refundedAmountPaise, 7450);
  assert.equal(savedPayment.state, 'partially_refunded');
  assert.equal(await LedgerJournal.countDocuments({ sourceType: 'refund', sourceId: String(operation._id), amountPaise: 7450 }), 1);
});

test('real MongoDB survives an ambiguous timeout and worker restart using provider reconciliation before retry', async () => {
  const { booking, payment } = await makeCapturedAssignmentBooking();
  const operation = await makePaidUnfulfilledRefund({ booking, payment });
  const { provider, calls, byReceipt } = makeRefundProvider({ onCreate: async ({ input, byReceipt: rows }) => {
    const row = { id: `rfnd_${new mongoose.Types.ObjectId()}`, payment_id: input.paymentId, amount: input.amountPaise, currency: 'INR', receipt: input.receipt, status: 'processed', created_at: Math.floor(Date.now() / 1000) };
    rows.set(input.receipt, row);
    throw Object.assign(new Error('socket closed after provider accepted request'), { code: 'ECONNRESET' });
  } });
  const firstWorker = createRekhaRefundService({ providerFactory: () => provider, readiness: async () => true });
  const first = await firstWorker.processOne({ operationId: operation._id });
  assert.equal(first.retryScheduled, true);
  const pending = await RefundOperation.findById(operation._id).lean();
  assert.equal(pending.state, 'unknown_reconcile');
  assert.equal((await RekhaPayment.findById(payment._id).lean()).refundReservedAmountPaise, operation.amountPaise);
  assert.equal(byReceipt.size, 1);

  const restartedWorker = createRekhaRefundService({ providerFactory: () => provider, readiness: async () => true });
  const recovered = await restartedWorker.processOne({ operationId: operation._id, at: new Date(pending.nextAttemptAt.getTime() + 1) });
  assert.equal(recovered.completed, true);
  assert.equal(calls.create.length, 1, 'reconciliation found the accepted provider refund instead of submitting a second refund');
  assert.equal((await RefundOperation.findById(operation._id)).state, 'succeeded');
});

test('real MongoDB retries transient provider failure and pending refunds without changing the idempotency key', async () => {
  const { booking, payment } = await makeCapturedAssignmentBooking();
  const operation = await makePaidUnfulfilledRefund({ booking, payment });
  const { provider, calls, byReceipt } = makeRefundProvider({ onCreate: async ({ input, byReceipt: rows, calls: providerCalls }) => {
    if (providerCalls.create.length === 1) throw Object.assign(new Error('provider unavailable'), { response: { status: 503 } });
    const row = { id: `rfnd_${new mongoose.Types.ObjectId()}`, payment_id: input.paymentId, amount: input.amountPaise, currency: 'INR', receipt: input.receipt, status: 'pending', created_at: Math.floor(Date.now() / 1000) };
    rows.set(input.receipt, row);
    return row;
  }, fetchStatus: ({ row, calls: providerCalls }) => providerCalls.fetch.length >= 2 ? 'processed' : row.status });
  const service = createRekhaRefundService({ providerFactory: () => provider, readiness: async () => true });
  const failedAttempt = await service.processOne({ operationId: operation._id });
  assert.equal(failedAttempt.retryScheduled, true);
  const retryable = await RefundOperation.findById(operation._id).lean();
  assert.equal(retryable.state, 'unknown_reconcile');
  await service.processOne({ operationId: operation._id, at: new Date(retryable.nextAttemptAt.getTime() + 1) });
  const pending = await RefundOperation.findById(operation._id).lean();
  assert.equal(pending.state, 'provider_pending');
  await service.processOne({ operationId: operation._id, at: new Date(pending.nextAttemptAt.getTime() + 1) });
  assert.equal((await RefundOperation.findById(operation._id)).state, 'succeeded');
  assert.equal(calls.create.length, 2);
  assert.equal(calls.create[0].idempotencyKey, calls.create[1].idempotencyKey);
  assert.equal(calls.fetch.length, 2);
});

test('real MongoDB serializes concurrent refund processing and never reserves beyond captured balance', async () => {
  const { booking, payment } = await makeCapturedAssignmentBooking();
  const operation = await makePaidUnfulfilledRefund({ booking, payment });
  const { provider, calls } = makeRefundProvider({ onCreate: async ({ input, byReceipt }) => {
    await new Promise((resolve) => setTimeout(resolve, 40));
    const row = { id: `rfnd_${new mongoose.Types.ObjectId()}`, payment_id: input.paymentId, amount: input.amountPaise, currency: 'INR', receipt: input.receipt, status: 'processed', created_at: Math.floor(Date.now() / 1000) };
    byReceipt.set(input.receipt, row);
    return row;
  } });
  const service = createRekhaRefundService({ providerFactory: () => provider, readiness: async () => true });
  const races = await Promise.allSettled([
    service.processOne({ operationId: operation._id }),
    service.processOne({ operationId: operation._id }),
  ]);
  assert.equal(races.filter((row) => row.status === 'fulfilled' && row.value.completed).length, 1);
  assert.equal(calls.create.length, 1);
  assert.equal(await LedgerJournal.countDocuments({ sourceType: 'refund', sourceId: String(operation._id) }), 1);

  const secondBooking = await makeCapturedAssignmentBooking();
  const full = await RefundOperation.create({
    payment: secondBooking.payment._id, booking: secondBooking.booking._id, idempotencyKey: `full-${secondBooking.payment._id}`,
    amountPaise: secondBooking.payment.capturedAmountPaise, currency: 'INR', policyVersion: 1, reason: 'cancellation_early',
  });
  const half = await RefundOperation.create({
    payment: secondBooking.payment._id, booking: secondBooking.booking._id, idempotencyKey: `half-${secondBooking.payment._id}`,
    amountPaise: Math.floor(secondBooking.payment.capturedAmountPaise / 2), currency: 'INR', policyVersion: 1, reason: 'cancellation_late',
  });
  const pendingProvider = makeRefundProvider({ initialStatus: 'pending' });
  const secondService = createRekhaRefundService({ providerFactory: () => pendingProvider.provider, readiness: async () => true });
  await secondService.processOne({ operationId: full._id });
  await assert.rejects(secondService.processOne({ operationId: half._id }), { code: 'REFUND_REMAINING_BALANCE_EXCEEDED' });
  assert.equal(pendingProvider.calls.create.length, 1);
  assert.equal((await RekhaPayment.findById(secondBooking.payment._id)).refundReservedAmountPaise, secondBooking.payment.capturedAmountPaise);
});

test('real MongoDB transaction rollback leaves the operation reserved for recovery and posts no partial ledger', async () => {
  const { booking, payment } = await makeCapturedAssignmentBooking();
  const operation = await makePaidUnfulfilledRefund({ booking, payment });
  const { provider, calls } = makeRefundProvider();
  const brokenEntryModel = { create: async () => { throw new Error('injected ledger-entry persistence failure'); } };
  const failingWorker = createRekhaRefundService({ providerFactory: () => provider, readiness: async () => true, entryModel: brokenEntryModel });
  await assert.rejects(failingWorker.processOne({ operationId: operation._id }), /injected ledger-entry persistence failure/);
  const afterRollback = await RefundOperation.findById(operation._id).lean();
  assert.equal(afterRollback.state, 'submitting');
  assert.equal(await LedgerJournal.countDocuments({ sourceType: 'refund', sourceId: String(operation._id) }), 0);
  assert.equal((await RekhaPayment.findById(payment._id)).refundedAmountPaise, 0);
  assert.equal((await RekhaPayment.findById(payment._id)).refundReservedAmountPaise, operation.amountPaise);

  await RefundOperation.updateOne({ _id: operation._id }, { $set: { leaseUntil: new Date(Date.now() - 1) } });
  const restartedWorker = createRekhaRefundService({ providerFactory: () => provider, readiness: async () => true });
  const recovered = await restartedWorker.processOne({ operationId: operation._id, at: new Date() });
  assert.equal(recovered.completed, true);
  assert.equal(calls.create.length, 1);
  assert.equal(await LedgerJournal.countDocuments({ sourceType: 'refund', sourceId: String(operation._id) }), 1);
});

test('Rekha demo checkout broadcasts one paid offer only to eligible online Helpers', async t => {
  const env = ['NODE_ENV', 'APP_ENV', 'REKHA_DEMO_PAYMENTS'];
  for (const key of env) {
    const old = process.env[key];
    t.after(() => { if (old === undefined) delete process.env[key]; else process.env[key] = old; });
  }
  process.env.NODE_ENV = 'development';
  process.env.APP_ENV = 'development';
  process.env.REKHA_DEMO_PAYMENTS = 'true';
  const booking = await makePayableBooking();
  const [first, second, offline, unapproved] = await Promise.all([
    makeOfferHelper(), makeOfferHelper(), makeOfferHelper({ isOnline: false }), makeOfferHelper({ verificationStatus: 'Pending' }),
  ]);
  const endpoint = baseUrl + '/bookings/' + booking._id;
  const pay = (token = ownerToken, method = 'card') => fetch(endpoint + '/demo-payment', {
    method: 'POST', body: JSON.stringify({ method, amount: 1 }),
    headers: { authorization: 'Bearer ' + token, 'Idempotency-Key': 'demo-' + booking._id, 'Content-Type': 'application/json' },
  });
  const jobs = async ({ user }) => {
    const token = jwt.sign({ id: String(user._id), role: 'Helper' }, process.env.JWT_SECRET);
    const res = await fetch(helperBaseUrl + '/jobs', { headers: { authorization: 'Bearer ' + token } });
    assert.equal(res.status, 200);
    return (await res.json()).assignments.filter(job => job._id === String(booking._id));
  };
  process.env.APP_ENV = 'production';
  assert.equal((await pay()).status, 404);
  process.env.APP_ENV = 'development';
  assert.equal((await pay(familyToken)).status, 404);
  assert.equal((await pay(ownerToken, 'cash')).status, 400);
  assert.equal(await RekhaPayment.countDocuments({ booking: booking._id }), 0);
  assert.deepEqual(await jobs(first), []);
  const result = await pay();
  const status = await result.json();
  assert.equal(result.status, 200, JSON.stringify(status));
  assert.equal(status.demoPaid, true);
  assert.equal(status.payments[0].demoMethod, 'card');
  assert.equal(status.bookingStatus, 'confirmed');
  assert.equal(status.payments[0].capturedAmountPaise, booking.priceSnapshot.totalAmountPaise);
  assert.equal((await pay()).status, 200);
  assert.equal(await RekhaPayment.countDocuments({ booking: booking._id }), 1);
  const offers = await RekhaAssignmentOffer.find({ booking: booking._id }).lean();
  assert.equal(offers.length, 1);
  const ids = offers[0].eligibleHelpers.map(String);
  assert.ok(ids.includes(String(first.helper._id)) && ids.includes(String(second.helper._id)));
  assert.ok(!ids.includes(String(offline.helper._id)) && !ids.includes(String(unapproved.helper._id)));
  const [visible] = await jobs(first);
  assert.equal(visible.isDemoPayment, true);
  assert.equal(visible.offerId, String(offers[0]._id));
  assert.equal((await jobs(second)).length, 1);
  assert.equal(visible.patient, undefined);
  assert.equal(visible.meetingCode, undefined);
  const accept = async ({ user }) => {
    const token = jwt.sign({ id: String(user._id), role: 'Helper' }, process.env.JWT_SECRET);
    const response = await fetch(helperBaseUrl + '/jobs/' + booking._id + '/accept', {
      method: 'POST', body: JSON.stringify({ offerId: visible.offerId }),
      headers: { authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    });
    return response.status;
  };
  assert.equal(await accept(first), 200);
  assert.deepEqual(await jobs(second), []);
  assert.equal(await accept(second), 409);
  const assigned = await RekhaBooking.findById(booking._id);
  assert.equal(String(assigned.helper), String(first.helper._id));
  assert.equal(assigned.assignmentState, 'assigned');

  // A visit outside every default shift stays queued without another payment.
  const early = await makePayableBooking({ slotStart: '05:30' });
  const payment = await fetch(baseUrl + '/bookings/' + early._id + '/demo-payment', {
    method: 'POST', headers: { authorization: 'Bearer ' + ownerToken, 'Idempotency-Key': 'demo-' + early._id },
  });
  assert.equal(payment.status, 200);
  const queued = await RekhaBooking.findById(early._id);
  assert.equal(queued.assignmentState, 'pending');
  assert.ok(queued.assignmentNextActionAt);
  assert.equal(await RekhaAssignmentOffer.countDocuments({ booking: early._id }), 0);
  await Helper.updateOne({ _id: offline.helper._id }, { $set: { isOnline: true, 'workingHours.start': '05:00' } });
  const worker = createRekhaAssignmentOfferService();
  const retried = await worker.advanceBooking({ bookingId: early._id, at: queued.assignmentNextActionAt });
  assert.equal(retried.offered, true);
  assert.deepEqual(retried.eligibleHelpers.map(String), [String(offline.helper._id)]);
  assert.equal(await RekhaPayment.countDocuments({ booking: early._id }), 1);
});
