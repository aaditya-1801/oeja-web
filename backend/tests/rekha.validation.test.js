import test from 'node:test';
import assert from 'node:assert/strict';
import { validateHospitalPayload } from '../validations/hospital.validation.js';
import { createRekhaBookingSchema, validateDate } from '../validations/rekhaBooking.validation.js';
import { validHospitalOperationalConfig } from '../controllers/hospital.controller.js';
import Hospital from '../models/Hospital.js';
import { generateHospitalLocalSlots, resolveHospitalLocalTime } from '../services/hospitalSlotTime.service.js';

const hospital = {
  name: 'Example Hospital', address: { line1: '1 Main Road', city: 'Pune', state: 'Maharashtra', pinCode: '411001' },
  location: { latitude: 18.5, longitude: 73.8 }, timeZone: 'Asia/Kolkata', departments: [{ name: 'Cardiology', enabled: true }],
  opdHours: [{ dayOfWeek: 1, intervals: [{ start: '09:00', end: '12:00' }] }], gates: ['North'], rekhaEnabled: true, hfrId: '', partner: null,
  bookingConfig: { slotIntervalMinutes: 15, defaultSlotCapacity: 2, departmentCapacities: [{ departmentName: 'Cardiology', capacity: 1 }], visitDurations: [{ code: 'half_day', label: 'Half day', minutes: 60 }] },
};

test('hospital payload accepts configured values and controller rejects overlapping or duplicate OPD configuration', async () => {
  assert.equal(validateHospitalPayload(hospital).error, undefined);
  const overlap = structuredClone(hospital);
  overlap.opdHours[0].intervals = [{ start: '09:00', end: '10:00' }, { start: '09:30', end: '11:00' }];
  assert.equal(validateHospitalPayload(overlap).error, undefined);
  assert.equal(validHospitalOperationalConfig(overlap), false);
  const duplicateDay = structuredClone(hospital);
  duplicateDay.opdHours.push({ dayOfWeek: 1, intervals: [] });
  assert.equal(validHospitalOperationalConfig(duplicateDay), false);
  const reservedDepartment = structuredClone(hospital);
  reservedDepartment.departments[0].name = '__SHARED__';
  assert.ok(validateHospitalPayload(reservedDepartment).error);
  const reservedOverride = structuredClone(hospital);
  reservedOverride.bookingConfig.departmentCapacities[0].departmentName = '__shared__';
  assert.ok(validateHospitalPayload(reservedOverride).error);
  const modelReserved = new Hospital({ ...hospital, departments: [{ name: '__SHARED__' }], location: { type: 'Point', coordinates: [73.8, 18.5] } });
  await assert.rejects(modelReserved.validate());
});

test('booking payload rejects client-controlled fields and date parser rejects impossible dates', () => {
  const input = { patientId: 'a'.repeat(24), hospitalId: 'b'.repeat(24), department: 'Cardiology', date: '2026-11-09', slotStart: '09:00', duration: 'half_day', notes: '' };
  assert.equal(createRekhaBookingSchema.validate(input).error, undefined);
  assert.equal(createRekhaBookingSchema.validate({ ...input, offsetMinutes: -300 }).error, undefined);
  assert.ok(createRekhaBookingSchema.validate({ ...input, bookedBy: 'attacker' }).error);
  assert.equal(validateDate('2026-02-30'), false);
  assert.equal(validateDate('2026-11-09'), true);
});

test('hourly visits accept a complete manual hospital address as an alternative to a listed hospital', () => {
  const manualHospital = { name: ' City Hospital ', address: { line1: '42 Main Road', city: 'Pune', state: 'Maharashtra', pinCode: '411001' } };
  const input = { patientId: 'a'.repeat(24), date: '2026-11-09', slotStart: '09:00', duration: 'hourly', expectedHours: 3 };
  const { error, value } = createRekhaBookingSchema.validate({ ...input, manualHospital });
  assert.equal(error, undefined);
  assert.equal(value.manualHospital.name, 'City Hospital');
  assert.ok(createRekhaBookingSchema.validate(input).error);
  assert.ok(createRekhaBookingSchema.validate({ ...input, manualHospital, hospitalId: 'b'.repeat(24) }).error);
  assert.ok(createRekhaBookingSchema.validate({ ...input, manualHospital, duration: 'half_day', department: 'OPD' }).error);
  assert.ok(createRekhaBookingSchema.validate({ ...input, manualHospital: { ...manualHospital, address: { ...manualHospital.address, pinCode: ' ' } } }).error);
  assert.equal(createRekhaBookingSchema.validate({ ...input, serviceType: 'park_walk' }).error, undefined);
});

test('hospital local time resolution skips spring gaps and exposes both fall-back folds', () => {
  assert.equal(resolveHospitalLocalTime('2026-03-08', '02:30', 'America/New_York').length, 0);
  const repeated = resolveHospitalLocalTime('2026-11-01', '01:30', 'America/New_York');
  assert.equal(repeated.length, 2);
  assert.notEqual(repeated[0].offsetMinutes, repeated[1].offsetMinutes);
  const slots = generateHospitalLocalSlots({ date: '2026-11-01', timeZone: 'America/New_York', opdIntervals: [{ start: '01:00', end: '02:00' }], slotIntervalMinutes: 30, durationMinutes: 30 });
  assert.equal(slots.filter((slot) => slot.start === '01:00').length, 2);
});

test('Hospital schema stores a Partner reference, geospatial point, and useful indexes', async () => {
  const hospitalModel = new Hospital({
    ...hospital, location: { type: 'Point', coordinates: [73.8, 18.5] }, partner: '507f1f77bcf86cd799439011',
  });
  await assert.doesNotReject(hospitalModel.validate());
  const indexes = Hospital.schema.indexes();
  assert.ok(indexes.some(([keys]) => keys.location === '2dsphere'));
  assert.ok(indexes.some(([keys]) => keys.partner === 1));
  assert.ok(indexes.some(([keys]) => keys.name === 'text'));
});
