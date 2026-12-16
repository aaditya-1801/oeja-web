import 'dotenv/config';
import mongoose from 'mongoose';
import Hospital from '../models/Hospital.js';
import RekhaSlotInventory from '../models/RekhaSlotInventory.js';
import RekhaBooking from '../models/RekhaBooking.js';
import PatientFamilyAccess from '../models/PatientFamilyAccess.js';
import RekhaAdminAuditEvent from '../models/RekhaAdminAuditEvent.js';
import VisitStep from '../models/VisitStep.js';
import { resolveHospitalLocalTime } from '../services/hospitalSlotTime.service.js';
import { SHARED_CAPACITY_DEPARTMENT_KEY } from '../constants/rekha.js';
import { isDeepStrictEqual } from 'node:util';

const ensureNoDuplicates = async (collection, groupId, description, match = {}) => {
  const [duplicate] = await collection.aggregate([
    { $match: match },
    { $group: { _id: groupId, count: { $sum: 1 }, ids: { $push: '$_id' } } },
    { $match: { count: { $gt: 1 } } }, { $limit: 1 },
  ]).toArray();
  if (duplicate) throw new Error(`Cannot install ${description} unique index: duplicate key ${JSON.stringify(duplicate._id)} (${duplicate.count} documents).`);
};

const migrateSlotOffsets = async () => {
  const cursor = RekhaSlotInventory.collection.find({ offsetMinutes: { $exists: false } });
  for await (const inventory of cursor) {
    const hospital = await Hospital.findById(inventory.hospital).select('timeZone').lean();
    if (!hospital?.timeZone) throw new Error(`Cannot resolve legacy slot ${inventory._id}: Hospital timezone is missing.`);
    const instants = resolveHospitalLocalTime(inventory.date, inventory.slotStart, hospital.timeZone);
    if (instants.length !== 1) throw new Error(`Cannot safely migrate legacy slot ${inventory._id}: local time resolves to ${instants.length} instants; inspect/reconcile it manually.`);
    await RekhaSlotInventory.collection.updateOne({ _id: inventory._id, offsetMinutes: { $exists: false } }, { $set: { offsetMinutes: instants[0].offsetMinutes } });
  }
};

const initializeHospitalFences = async () => {
  await Hospital.collection.updateMany({ bookingActivitySeq: { $exists: false } }, { $set: { bookingActivitySeq: 0 } });
  await Hospital.collection.updateMany({ bookingReservations: { $exists: false } }, { $set: { bookingReservations: [] } });
};

const normalizeSharedCapacityKeys = async () => {
  const reservedName = new RegExp(`^${SHARED_CAPACITY_DEPARTMENT_KEY}$`, 'i');
  const conflictingHospital = await Hospital.exists({ $or: [
    { 'departments.name': reservedName },
    { 'bookingConfig.departmentCapacities.departmentName': reservedName },
  ] });
  if (conflictingHospital) throw new Error(`A hospital uses reserved department identifier ${SHARED_CAPACITY_DEPARTMENT_KEY}; rename it before migrating shared capacity keys.`);

  const inventoryCursor = RekhaSlotInventory.collection.find({ $or: [{ departmentKey: '' }, { departmentKey: { $exists: false } }, { departmentKey: null }] });
  for await (const inventory of inventoryCursor) {
    await RekhaSlotInventory.collection.updateOne({ _id: inventory._id }, { $set: { departmentKey: SHARED_CAPACITY_DEPARTMENT_KEY } });
  }

  const bookingsCursor = RekhaBooking.collection.find({ 'reservedSlotKeys.departmentKey': { $in: ['', null] } });
  for await (const booking of bookingsCursor) {
    const reservedSlotKeys = (booking.reservedSlotKeys || []).map((key) => ({
      ...key,
      departmentKey: key.departmentKey == null || key.departmentKey === '' ? SHARED_CAPACITY_DEPARTMENT_KEY : key.departmentKey,
    }));
    await RekhaBooking.collection.updateOne({ _id: booking._id }, { $set: { reservedSlotKeys } });
  }
};

const run = async () => {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required.');
  await mongoose.connect(process.env.MONGO_URI);
  await initializeHospitalFences();
  await migrateSlotOffsets();
  await normalizeSharedCapacityKeys();
  await ensureNoDuplicates(RekhaSlotInventory.collection, { hospital: '$hospital', date: '$date', slotStart: '$slotStart', offsetMinutes: '$offsetMinutes', departmentKey: '$departmentKey' }, 'slot inventory');
  await ensureNoDuplicates(PatientFamilyAccess.collection, { patient: '$patient', familyUser: '$familyUser' }, 'patient-family access');
  await ensureNoDuplicates(RekhaBooking.collection, { bookedBy: '$bookedBy', idempotencyKey: '$idempotencyKey' }, 'booking idempotency', { idempotencyKey: { $type: 'string' } });
  await ensureNoDuplicates(VisitStep.collection, { eventId: '$eventId' }, 'visit-step event');

  // Create all declared indexes; unlike syncIndexes(), this never drops unrelated indexes.
  await Promise.all([Hospital, RekhaSlotInventory, RekhaBooking, PatientFamilyAccess, RekhaAdminAuditEvent, VisitStep].map((model) => model.createIndexes()));

  const legacyKey = { hospital: 1, date: 1, slotStart: 1, departmentKey: 1 };
  const inventoryIndexes = await RekhaSlotInventory.collection.indexes();
  const legacy = inventoryIndexes.find((index) => index.unique && isDeepStrictEqual(index.key, legacyKey));
  if (legacy) await RekhaSlotInventory.collection.dropIndex(legacy.name);

  const required = await RekhaSlotInventory.collection.indexes();
  if (!required.some((index) => index.unique && isDeepStrictEqual(index.key, { hospital: 1, date: 1, slotStart: 1, offsetMinutes: 1, departmentKey: 1 }))) throw new Error('Required unique slot-inventory index is still missing.');
  const familyIndexes = await PatientFamilyAccess.collection.indexes();
  if (!familyIndexes.some((index) => index.unique && isDeepStrictEqual(index.key, { patient: 1, familyUser: 1 }))) throw new Error('Required unique patient-family index is still missing.');
  const bookingIndexes = await RekhaBooking.collection.indexes();
  if (!bookingIndexes.some((index) => index.unique && isDeepStrictEqual(index.key, { bookedBy: 1, idempotencyKey: 1 }) && isDeepStrictEqual(index.partialFilterExpression, { idempotencyKey: { $type: 'string' } }))) throw new Error('Required booking idempotency index is still missing or has the wrong partial filter expression.');
  const visitStepIndexes = await VisitStep.collection.indexes();
  if (!visitStepIndexes.some((index) => index.unique && isDeepStrictEqual(index.key, { eventId: 1 }))) throw new Error('Required unique VisitStep event index is still missing.');
  console.info('Rekha indexes created and verified.');
};

run().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => mongoose.disconnect());
