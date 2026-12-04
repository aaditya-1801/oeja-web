import test from 'node:test';
import assert from 'node:assert/strict';
import Hospital from '../models/Hospital.js';
import Partner from '../models/Partner.js';
import { createHospital } from '../controllers/hospital.controller.js';

const payload = {
  name: 'Test Hospital', address: { line1: 'Main Road', city: 'Pune', state: 'Maharashtra', pinCode: '411001' },
  location: { latitude: 18.5, longitude: 73.8 }, timeZone: 'Asia/Kolkata', departments: [{ name: 'Cardiology', enabled: true }],
  opdHours: [{ dayOfWeek: 1, intervals: [{ start: '09:00', end: '12:00' }] }], gates: ['North'], rekhaEnabled: true,
  partner: '507f1f77bcf86cd799439013', hfrId: '',
  bookingConfig: { slotIntervalMinutes: 15, defaultSlotCapacity: 4, departmentCapacities: [], visitDurations: [{ code: 'half_day', label: 'Half day', minutes: 60 }] },
};
const responseMock = () => ({ statusCode: 200, body: null, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } });

test('Admin hospital creation stores Partner association and audit events atomically in the hospital outbox', async () => {
  const originals = { create: Hospital.create, exists: Partner.exists };
  let stored;
  try {
    Partner.exists = async (filter) => filter._id === payload.partner;
    Hospital.create = async (input) => { stored = input; return { _id: 'new-hospital', rekhaEnabled: true, toObject: () => ({ ...input, _id: 'new-hospital' }) }; };
    const res = responseMock();
    await createHospital({ body: structuredClone(payload), user: { _id: 'admin-actor' }, headers: { 'x-request-id': 'hospital-create-1' } }, res);
    assert.equal(res.statusCode, 201);
    assert.equal(stored.partner, payload.partner);
    assert.deepEqual(stored.location, { type: 'Point', coordinates: [73.8, 18.5] });
    assert.deepEqual(stored.auditOutbox.map((event) => event.action), ['HOSPITAL_CREATED', 'REKHA_ENABLED']);
    assert.ok(stored.auditOutbox.every((event) => event.adminActorId === 'admin-actor' && event.requestId === 'hospital-create-1'));
    assert.equal(Object.hasOwn(res.body.hospital, 'auditOutbox'), false);
  } finally {
    Hospital.create = originals.create;
    Partner.exists = originals.exists;
  }
});

test('invalid Admin hospital configuration is rejected before persistence', async () => {
  const originalCreate = Hospital.create;
  try {
    Hospital.create = async () => { throw new Error('Should not persist invalid configuration'); };
    const invalid = structuredClone(payload);
    invalid.opdHours[0].intervals = [{ start: '09:00', end: '10:00' }, { start: '09:30', end: '11:00' }];
    const res = responseMock();
    await createHospital({ body: invalid, user: { _id: 'admin-actor' }, headers: {} }, res);
    assert.equal(res.statusCode, 400);
  } finally { Hospital.create = originalCreate; }
});
