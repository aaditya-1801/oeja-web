import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import express from 'express';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import User from '../../models/User.js';
import Helper from '../../models/Helper.js';
import Hospital from '../../models/Hospital.js';
import Patient from '../../models/Patient.js';
import RekhaBooking from '../../models/RekhaBooking.js';
import RekhaSlotInventory from '../../models/RekhaSlotInventory.js';
import VisitStep from '../../models/VisitStep.js';
import PatientFamilyAccess from '../../models/PatientFamilyAccess.js';
import RekhaAssignmentOffer from '../../models/RekhaAssignmentOffer.js';
import RekhaOperationsAlert from '../../models/RekhaOperationsAlert.js';
import AdminAuditEvent from '../../models/AdminAuditEvent.js';
import adminRoutes from '../../routes/admin.routes.js';
import helperRoutes from '../../routes/helper.routes.js';
import { discoverAvailableRekhaWorkers } from '../../controllers/helper.controller.js';
import { signAccess } from '../../src/modules/auth/crypto.js';

test('Admin approval directory and access actions enforce role, operational safety and Rekha eligibility', { timeout: 30_000 }, async (t) => {
  const uri = process.env.MONGO_REKHA_TEST_URI;
  assert.match(uri || '', /oeja_rekha_(it|test)/, 'use the disposable replica-set test database');
  await mongoose.connect(uri, { dbName: `oeja_rekha_test_admin_${process.pid}` });
  t.after(async () => {
    try { await mongoose.connection.dropDatabase(); } finally { await mongoose.disconnect(); }
  });
  process.env.JWT_SECRET ||= 'isolated-admin-integration-fixture-secret';
  process.env.JWT_ACCESS_SECRET ||= 'isolated-admin-integration-access-secret';
  await Promise.all([RekhaBooking, RekhaSlotInventory, VisitStep, PatientFamilyAccess, RekhaAssignmentOffer, RekhaOperationsAlert]
    .map((model) => model.createIndexes()));
  const roles = ['Patient', 'Doctor', 'Partner', 'Volunteer', 'Helper', 'Admin', 'Researcher'];
  const accounts = {};
  for (const [index, role] of roles.entries()) {
    accounts[role] = await User.create({
      firstName: role, lastName: 'Synthetic', role, status: 'Approved',
      phone: `+91900000700${index}`, email: `test-${role.toLowerCase()}@example.test`, password: 'synthetic-use-only-42!',
    });
  }
  const admin = signAccess(accounts.Admin, true);
  const patientToken = jwt.sign({ id: accounts.Patient.id, role: 'Patient' }, process.env.JWT_SECRET);
  const helper = await Helper.create({ user: accounts.Helper._id, verificationStatus: 'Approved', isOnline: true });
  const patient = await Patient.create({ user: accounts.Patient._id });
  const app = express();
  app.use(express.json());
  app.use('/api/admin', adminRoutes);
  app.use('/api/rekha/helpers', helperRoutes);
  app.get('/api/test/workers', discoverAvailableRekhaWorkers);
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  async function request(path, { token = admin, body } = {}) {
    return fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
      method: body ? 'PUT' : 'GET', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body), signal: AbortSignal.timeout(6000),
    });
  }

  const all = await request('/admin/users');
  assert.equal(all.status, 200);
  assert.equal(all.headers.get('cache-control'), 'private, no-store');
  const directory = await all.json();
  assert.deepEqual(directory.users.map(({ role }) => role).sort(), [...roles].sort());
  assert.ok(directory.users.every((item) => !Object.hasOwn(item, 'password')));
  assert.equal((await (await request('/admin/users?limit=2&page=2')).json()).hasMore, true);
  assert.equal((await (await request('/admin/users?search=Patient%20Synthetic')).json()).total, 1);
  assert.equal((await (await request('/admin/users?search=.*')).json()).total, 0);
  assert.equal((await request('/admin/users', { token: patientToken })).status, 403);
  assert.equal((await request(`/admin/users/${accounts.Admin.id}/access`, {
    body: { active: false, expectedActive: true },
  })).status, 403);

  const patientPath = `/admin/users/${accounts.Patient.id}/access`;
  assert.equal((await request(patientPath, { body: { active: false, expectedActive: false } })).status, 409);
  assert.equal((await request(patientPath, { body: { active: false, expectedActive: true } })).status, 200);
  assert.equal((await request('/admin/users', { token: patientToken })).status, 401);
  assert.equal((await (await request('/admin/users?access=suspended')).json()).total, 1);
  assert.equal((await request(patientPath, { body: { active: true, expectedActive: false } })).status, 200);
  assert.equal(await AdminAuditEvent.countDocuments({ targetUserId: accounts.Patient._id }), 2);

  const workers = () => request('/test/workers').then((response) => response.json());
  assert.equal((await workers()).workers.length, 1);
  const servicePath = `/admin/rekha-helpers/${helper.id}/services`;
  assert.equal((await request(servicePath, { body: { approvedServices: ['admin'] } })).status, 400);
  assert.equal((await request(servicePath, {
    body: { approvedServices: [], expectedApprovedServices: ['report_pickup'] },
  })).status, 409);
  assert.equal((await request(servicePath, {
    body: { approvedServices: [], expectedApprovedServices: ['hospital_visit'] },
  })).status, 200);
  assert.equal((await workers()).workers.length, 0);
  assert.deepEqual((await (await request('/admin/users?role=Helper')).json()).users[0].helper.services, []);
  assert.equal((await request(servicePath, { body: { approvedServices: ['hospital_visit'] } })).status, 200);
  assert.equal((await workers()).workers.length, 1);
  assert.equal(await AdminAuditEvent.countDocuments({ helperId: helper._id, action: 'HELPER_SERVICES_UPDATED' }), 2);

  await RekhaBooking.create({
    patient: patient._id, bookedBy: patient.user, helper: helper._id, date: '2030-01-01',
    slotStart: '10:00', durationCode: 'half_day', durationMinutes: 240, status: 'confirmed', visitStatus: 'assigned',
  });
  assert.equal((await request(`/admin/users/${accounts.Helper.id}/access`, {
    body: { active: false, expectedActive: true },
  })).status, 409);
  assert.equal((await Helper.findById(helper.id).lean()).isOnline, true);

  const hospital = await Hospital.create({
    name: 'Synthetic facility without coordinates', timeZone: 'Asia/Kolkata', partnerType: 'Hospital',
    address: { line1: 'Sample Road', city: 'Pune', state: 'Maharashtra', pinCode: '411001' },
    departments: [{ name: 'General OPD', enabled: true }],
    opdHours: [{ dayOfWeek: 1, intervals: [{ start: '09:00', end: '17:00' }] }],
    bookingConfig: { slotIntervalMinutes: 60, defaultSlotCapacity: 3,
      visitDurations: [{ code: 'half_day', label: 'Half day', minutes: 240 }] },
  });
  await Hospital.collection.updateOne({ _id: hospital._id }, { $unset: { bookingActivitySeq: '', bookingReservations: '' } });
  const facilities = await (await request('/admin/rekha-hospitals')).json();
  assert.equal(facilities.hospitals[0].rekhaReady, true);
  const enabled = await request(`/admin/rekha-hospitals/${hospital.id}`, { body: { rekhaEnabled: true } });
  assert.equal(enabled.status, 200, JSON.stringify(await enabled.clone().json()));
  assert.equal((await enabled.json()).hospital.rekhaEnabled, true);
});
