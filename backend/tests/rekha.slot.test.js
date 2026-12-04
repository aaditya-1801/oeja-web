import test from 'node:test';
import assert from 'node:assert/strict';
import { capacityDepartmentKey, makeSlotKeys, releaseSlotKeys, reserveSlotKeys, REKHA_BOOKING_HOLD_MS, slotCapacity } from '../services/rekhaSlot.service.js';
import { SHARED_CAPACITY_DEPARTMENT_KEY } from '../constants/rekha.js';

const hospital = {
  _id: 'hospital-a',
  timeZone: 'America/New_York',
  opdHours: [{ dayOfWeek: 1, intervals: [{ start: '09:00', end: '10:00' }, { start: '11:00', end: '11:30' }] }],
  bookingConfig: { slotIntervalMinutes: 15, defaultSlotCapacity: 4, departmentCapacities: [{ departmentName: 'Cardiology', capacity: 1 }], visitDurations: [] },
};

const makeInventory = () => {
  const rows = new Map();
  const rowKey = (query) => `${query.hospital}|${query.date}|${query.slotStart}|${query.offsetMinutes}|${query.departmentKey}`;
  return {
    rows,
    async updateOne(query, update, options = {}) {
      const key = rowKey(query);
      if (update.$setOnInsert) {
        if (!rows.has(key) && options.upsert) rows.set(key, { activeBookingIds: [] });
        return { modifiedCount: 0 };
      }
      const row = rows.get(key);
      if (!row) return { modifiedCount: 0 };
      if (update.$addToSet) {
        const id = update.$addToSet.activeBookingIds;
        const max = query.$expr.$lt[1];
        if (row.activeBookingIds.includes(id) || row.activeBookingIds.length >= max) return { modifiedCount: 0 };
        row.activeBookingIds.push(id);
        return { modifiedCount: 1 };
      }
      if (update.$pull) {
        const id = update.$pull.activeBookingIds;
        const before = row.activeBookingIds.length;
        row.activeBookingIds = row.activeBookingIds.filter((value) => value !== id);
        return { modifiedCount: before === row.activeBookingIds.length ? 0 : 1 };
      }
      return { modifiedCount: 0 };
    },
    async exists(query) { return rows.has(rowKey(query)) && rows.get(rowKey(query)).activeBookingIds.includes(query.activeBookingIds); },
  };
};

test('slot generation respects configured OPD windows and intervals', () => {
  const keys = makeSlotKeys(hospital, '2026-11-09', 30, 'Cardiology'); // Monday
  assert.deepEqual(keys.map((slot) => slot.start), ['09:00', '09:15', '09:30', '11:00']);
});

test('booking hold is the blueprint-defined ten minutes', () => {
  assert.equal(REKHA_BOOKING_HOLD_MS, 10 * 60 * 1000);
});

test('department-specific capacity overrides the shared hospital capacity', () => {
  assert.equal(slotCapacity(hospital, 'Cardiology'), 1);
  assert.equal(capacityDepartmentKey(hospital, 'Cardiology'), 'Cardiology');
  assert.equal(slotCapacity(hospital, 'Neurology'), 4);
  assert.equal(capacityDepartmentKey(hospital, 'Neurology'), SHARED_CAPACITY_DEPARTMENT_KEY);
  assert.equal(makeSlotKeys(hospital, '2026-11-09', 30, 'Neurology')[0].keys[0].departmentKey, SHARED_CAPACITY_DEPARTMENT_KEY);
});

test('concurrent mock reservations cannot exceed configured slot capacity', async () => {
  const inventoryModel = makeInventory();
  const key = { slotStart: '09:00', offsetMinutes: -300, departmentKey: 'Cardiology' };
  const attempt = (bookingId) => reserveSlotKeys({ hospital, date: '2026-11-09', keys: [key], department: 'Cardiology', bookingId, inventoryModel });
  const outcomes = await Promise.allSettled([attempt('booking-a'), attempt('booking-b')]);
  assert.equal(outcomes.filter((item) => item.status === 'fulfilled').length, 1);
  assert.equal(outcomes.filter((item) => item.status === 'rejected' && item.reason.code === 'SLOT_FULL').length, 1);
  assert.equal([...inventoryModel.rows.values()][0].activeBookingIds.length, 1);
});

test('failed multi-interval reservation releases its earlier interval', async () => {
  const inventoryModel = makeInventory();
  const secondKey = { slotStart: '09:15', offsetMinutes: -300, departmentKey: 'Cardiology' };
  await inventoryModel.updateOne({ hospital: hospital._id, date: '2026-11-09', ...secondKey }, { $setOnInsert: { activeBookingIds: [] } }, { upsert: true });
  inventoryModel.rows.get('hospital-a|2026-11-09|09:15|-300|Cardiology').activeBookingIds.push('other-booking');
  await assert.rejects(reserveSlotKeys({
    hospital, date: '2026-11-09', keys: [{ slotStart: '09:00', offsetMinutes: -300, departmentKey: 'Cardiology' }, secondKey],
    department: 'Cardiology', bookingId: 'new-booking', inventoryModel,
  }), { code: 'SLOT_FULL' });
  assert.equal(inventoryModel.rows.get('hospital-a|2026-11-09|09:00|-300|Cardiology').activeBookingIds.length, 0);
  assert.deepEqual(inventoryModel.rows.get('hospital-a|2026-11-09|09:15|-300|Cardiology').activeBookingIds, ['other-booking']);
});

test('cancellation release is idempotent and cannot remove a newer booking from the same slot', async () => {
  const inventoryModel = makeInventory();
  const key = { slotStart: '09:00', offsetMinutes: -300, departmentKey: 'Cardiology' };
  await inventoryModel.updateOne({ hospital: hospital._id, date: '2026-11-09', ...key }, { $setOnInsert: { activeBookingIds: [] } }, { upsert: true });
  inventoryModel.rows.get('hospital-a|2026-11-09|09:00|-300|Cardiology').activeBookingIds.push('cancelled-booking', 'newer-booking');
  const release = { hospitalId: hospital._id, date: '2026-11-09', keys: [key], bookingId: 'cancelled-booking', inventoryModel };
  await releaseSlotKeys(release);
  await releaseSlotKeys(release);
  assert.deepEqual(inventoryModel.rows.get('hospital-a|2026-11-09|09:00|-300|Cardiology').activeBookingIds, ['newer-booking']);
});
