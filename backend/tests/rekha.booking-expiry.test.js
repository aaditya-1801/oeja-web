import test from 'node:test';
import assert from 'node:assert/strict';
import { processRekhaBookingRecovery } from '../services/rekhaBookingExpiry.service.js';

const setupModels = (candidate) => {
  const updates = [];
  const bookingModel = {
    find: (filter) => ({ select() { this.filter = filter; return this; }, async lean() { return [candidate]; } }),
    findOneAndUpdate(filter, update) {
      updates.push({ filter, update });
      return { async lean() {
        if (candidate.capacityReservationState === 'held' && candidate.status === 'pending_payment' && filter.expiresAt && candidate.expiresAt > filter.expiresAt.$lte) return null;
        if (candidate.capacityReservationState !== filter.capacityReservationState || candidate.status !== filter.status) return null;
        Object.assign(candidate, update.$set);
        return structuredClone(candidate);
      } };
    },
    async updateOne(filter, update) { updates.push({ filter, update }); Object.assign(candidate, update.$set); return { modifiedCount: 1 }; },
  };
  const hospitalModel = {
    find: () => ({ select() { return this; }, async lean() { return []; } }),
    async updateOne() { return { modifiedCount: 1 }; },
  };
  return { bookingModel, hospitalModel, updates };
};

test('expiry atomically claims only a due held booking before releasing its own reservation', async () => {
  const now = new Date('2026-11-09T10:00:00Z');
  const candidate = { _id: 'old-booking', hospital: 'hospital-a', date: '2026-11-09', expiresAt: new Date('2026-11-09T09:59:00Z'), reservedSlotKeys: [{ slotStart: '09:00', offsetMinutes: 0, departmentKey: '' }], capacityReservationState: 'held', status: 'pending_payment' };
  const { bookingModel, hospitalModel, updates } = setupModels(candidate);
  const released = [];
  const count = await processRekhaBookingRecovery(now, { bookingModel, hospitalModel, release: async (input) => released.push(input) });
  assert.equal(count, 1);
  assert.equal(updates[0].update.$set.status, 'expired');
  assert.equal(updates.at(-1).update.$set.capacityReservationState, 'released');
  assert.equal(released[0].bookingId, 'old-booking');
});

test('a booking that loses the expiry compare-and-set releases no capacity', async () => {
  const candidate = { _id: 'progressed', status: 'confirmed', capacityReservationState: 'held', expiresAt: new Date(0), reservedSlotKeys: [] };
  const { bookingModel, hospitalModel } = setupModels(candidate);
  const released = [];
  await processRekhaBookingRecovery(new Date(), { bookingModel, hospitalModel, release: async (input) => released.push(input) });
  assert.deepEqual(released, []);
});

test('a stale partial reservation transitions to compensation before release', async () => {
  const candidate = { _id: 'stale', status: 'pending_payment', capacityReservationState: 'reserving', reservationLeaseUntil: new Date(0), hospital: 'h', date: '2026-11-09', reservedSlotKeys: [{ slotStart: '09:00', offsetMinutes: 0, departmentKey: '' }] };
  const { bookingModel, hospitalModel, updates } = setupModels(candidate);
  const released = [];
  await processRekhaBookingRecovery(new Date(), { bookingModel, hospitalModel, release: async (input) => released.push(input) });
  assert.equal(updates[0].update.$set.capacityReservationState, 'compensating');
  assert.equal(released[0].bookingId, 'stale');
});
