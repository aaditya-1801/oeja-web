import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { migrateGuestUsers } from '../../../../scripts/migrate-guest-users.js';
import User from '../../../../models/User.js';
import Patient from '../../../../models/Patient.js';
import GuestUser from '../../../../models/GuestUser.js';
import Payment from '../../../../models/Payment.js';
import Appointment from '../../../../models/Appointment.js';
import AuditLog from '../../../../models/AuditLog.js';
import EmergencyRequest from '../../../../models/EmergencyRequest.js';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

// An explicit test URI is mandatory; production connection settings are never used.
test('migration dry run, idempotency, mappings and rollback', {
  skip: !process.env.AUTH_TEST_MONGO_URI,
  timeout: 60000,
}, async t => {
  // This suite is intentionally local-only, even if an Atlas URI is supplied.
  assert.match(process.env.AUTH_TEST_MONGO_URI, /^mongodb:\/\/127\.0\.0\.1:\d+\//);
  const dbName = `oeja_phase4_test_${crypto.randomBytes(8).toString('hex')}`;
  await mongoose.connect(process.env.AUTH_TEST_MONGO_URI, { dbName, serverSelectionTimeoutMS: 5000 });
  t.after(async () => {
    // Cleanup is restricted to this generated test database.
    if (mongoose.connection.name !== dbName || !/^oeja_phase4_test_[a-f0-9]{16}$/.test(dbName)) throw new Error('Unsafe cleanup');
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  for (const Model of [User, Patient, GuestUser, Payment, Appointment, AuditLog, EmergencyRequest]) await Model.init();
  const guest = await GuestUser.create({ name: 'Migration fixture', phone: '+15555550123', isVerified: true });
  const targetPatient = new mongoose.Types.ObjectId();
  // Raw inserts isolate migration mapping tests from unrelated required fields.
  await Payment.collection.insertOne({ guestUser: guest._id });
  await Appointment.collection.insertOne({ guestUser: guest._id });
  await AuditLog.collection.insertOne({ performedByGuest: guest._id, targetPatient });
  await EmergencyRequest.collection.insertOne({ requesterGuest: guest._id, requesterType: 'Guest', idempotencyKey: 'fixture' });

  // Exercise the actual CLI with an explicit local URI, overriding dotenv values.
  const cli = async (...args) => {
    const uri = new URL(process.env.AUTH_TEST_MONGO_URI);
    uri.pathname = `/${dbName}`;
    const output = await promisify(execFile)(process.execPath, [
      fileURLToPath(new URL('../../../../scripts/migrate-guest-users.js', import.meta.url)), ...args,
    ], { env: { ...process.env, MONGODB_URI: uri.href } });
    assert.equal(output.stderr, '');
    assert.equal(output.stdout.includes(guest.phone), false);
    assert.equal(output.stdout.includes(guest.name), false);
    return JSON.parse(output.stdout);
  };
  // Compare every collection before/after preview, including reference fields.
  const snapshot = async () => JSON.stringify(await Promise.all(
    [User, Patient, GuestUser, Payment, Appointment, AuditLog, EmergencyRequest]
      .map(Model => Model.find().sort({ _id: 1 }).lean()),
  ));
  const before = await snapshot();
  assert.equal((await cli('--dry-run')).migratedNew, 1);
  assert.equal(await snapshot(), before);
  assert.equal(await User.countDocuments(), 0);
  const first = await cli();
  assert.equal(first.errors, 0);
  assert.equal(first.migratedNew, 1);
  const user = await User.findOne();
  const patient = await Patient.findOne();
  assert.equal(user.firstName, undefined);
  assert.equal(user.lastName, undefined);
  assert.match(patient.oejaId, /^[0-9A-HJKMNP-TV-Z]{10}$/);
  assert.equal(String((await Payment.findOne()).patient), String(patient._id));
  assert.equal(String((await Appointment.findOne()).patient), String(patient._id));
  assert.equal(String((await AuditLog.findOne()).performedBy), String(user._id));
  assert.equal(String((await AuditLog.findOne()).targetPatient), String(targetPatient));
  assert.equal((await EmergencyRequest.findOne()).requesterType, 'User');
  const second = await cli();
  assert.equal(second.migratedNew, 0);
  assert.equal(second.errors, 0);
  assert.equal(second.updatedPayments, 0);
  assert.equal(second.updatedAppointments, 0);
  assert.equal(second.updatedAuditLogs, 0);
  assert.equal(second.updatedEmergencyRequests, 0);
  assert.equal(await Patient.countDocuments(), 1);
  assert.equal(JSON.stringify(second).includes(guest.phone), false);

  // A conflicting reference must abort both newly created identity documents.
  const conflict = await GuestUser.create({ name: 'Conflict fixture', phone: '+15555550124', isVerified: true });
  // Fail after Payment and Appointment writes to prove those writes roll back too.
  await Payment.collection.insertOne({ guestUser: conflict._id });
  await Appointment.collection.insertOne({ guestUser: conflict._id });
  await AuditLog.collection.insertOne({ performedByGuest: conflict._id, performedBy: new mongoose.Types.ObjectId() });
  const beforeFailure = await snapshot();
  assert.equal((await migrateGuestUsers()).errors, 1);
  assert.equal(await User.countDocuments(), 1);
  assert.equal(await Patient.countDocuments(), 1);
  assert.equal(await snapshot(), beforeFailure);
});
