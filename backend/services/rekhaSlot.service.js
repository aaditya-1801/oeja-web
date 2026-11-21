import RekhaSlotInventory from '../models/RekhaSlotInventory.js';
import { generateHospitalLocalSlots } from './hospitalSlotTime.service.js';
import { SHARED_CAPACITY_DEPARTMENT_KEY } from '../constants/rekha.js';

export const REKHA_BOOKING_HOLD_MS = 10 * 60 * 1000;

export const makeSlotKeys = (hospital, date, durationMinutes, department) => {
  const day = new Date(`${date}T00:00:00.000Z`).getUTCDay();
  const hours = hospital.opdHours.find((entry) => entry.dayOfWeek === day);
  const step = hospital.bookingConfig?.slotIntervalMinutes;
  if (!hours || !step) return [];
  const departmentKey = capacityDepartmentKey(hospital, department);
  return generateHospitalLocalSlots({ date, timeZone: hospital.timeZone, opdIntervals: hours.intervals, slotIntervalMinutes: step, durationMinutes })
    .map((slot) => ({ ...slot, keys: slot.inventoryKeys.map((key) => ({ ...key, departmentKey })) }));
};

export const slotCapacity = (hospital, department) => {
  const override = hospital.bookingConfig?.departmentCapacities?.find((entry) => entry.departmentName === department);
  return override?.capacity ?? hospital.bookingConfig?.defaultSlotCapacity;
};

export const capacityDepartmentKey = (hospital, department) =>
  hospital.bookingConfig?.departmentCapacities?.some((entry) => entry.departmentName === department) ? department : SHARED_CAPACITY_DEPARTMENT_KEY;

export const getSlotAvailability = async ({ hospital, date, department, durationMinutes, inventoryModel = RekhaSlotInventory }) => {
  const keys = makeSlotKeys(hospital, date, durationMinutes, department);
  const departmentKey = capacityDepartmentKey(hospital, department);
  const capacity = slotCapacity(hospital, department);
  if (!capacity || !keys.length) return [];
  const intervalKeys = keys.flatMap((slot) => slot.keys);
  const rows = await inventoryModel.find({
    hospital: hospital._id, date, departmentKey,
    slotStart: { $in: [...new Set(intervalKeys.map((key) => key.slotStart))] },
    offsetMinutes: { $in: [...new Set(intervalKeys.map((key) => key.offsetMinutes))] },
  }).select('slotStart offsetMinutes activeBookingIds').lean();
  const counts = new Map(rows.map((row) => [`${row.slotStart}|${row.offsetMinutes}`, row.activeBookingIds.length]));
  const results = [];
  for (const slot of keys) {
    const occupiedCounts = slot.keys.map((key) => counts.get(`${key.slotStart}|${key.offsetMinutes}`) || 0);
    if (occupiedCounts.every((count) => count < capacity)) {
      const { keys: _keys, ...publicSlot } = slot;
      results.push({ ...publicSlot, remainingCapacity: Math.min(...occupiedCounts.map((count) => capacity - count)) });
    }
  }
  return results;
};

const keyFilter = (hospitalId, date, key) => ({
  hospital: hospitalId, date, slotStart: key.slotStart, departmentKey: key.departmentKey,
  ...(Number.isInteger(key.offsetMinutes) ? { offsetMinutes: key.offsetMinutes } : {}),
});

export const reserveSlotKeys = async ({ hospital, date, keys, department, bookingId, inventoryModel = RekhaSlotInventory, beforeReserveKey = async () => {} }) => {
  const capacity = slotCapacity(hospital, department);
  if (!capacity || !keys.length) throw new Error('Hospital booking capacity is not configured.');
  const added = [];
  try {
    for (const key of keys) {
      await beforeReserveKey(key);
      try {
        await inventoryModel.updateOne(keyFilter(hospital._id, date, key), { $setOnInsert: { activeBookingIds: [] } }, { upsert: true });
      } catch (error) {
        if (error.code !== 11000) throw error;
      }
      const result = await inventoryModel.updateOne({
        ...keyFilter(hospital._id, date, key), activeBookingIds: { $ne: bookingId },
        $expr: { $lt: [{ $size: '$activeBookingIds' }, capacity] },
      }, { $addToSet: { activeBookingIds: bookingId } });
      if (result.modifiedCount !== 1) {
        const alreadyReserved = await inventoryModel.exists({ ...keyFilter(hospital._id, date, key), activeBookingIds: bookingId });
        if (!alreadyReserved) throw Object.assign(new Error('That time is no longer available.'), { code: 'SLOT_FULL' });
      }
      added.push(key);
    }
  } catch (error) {
    await releaseSlotKeys({ hospitalId: hospital._id, date, keys: added, bookingId, inventoryModel });
    throw error;
  }
};

export const releaseSlotKeys = async ({ hospitalId, date, keys, bookingId, inventoryModel = RekhaSlotInventory }) => {
  for (const key of keys || []) {
    await inventoryModel.updateOne(keyFilter(hospitalId, date, key), { $pull: { activeBookingIds: bookingId } });
  }
};
