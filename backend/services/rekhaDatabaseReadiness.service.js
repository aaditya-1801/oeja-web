import mongoose from 'mongoose';
import { isDeepStrictEqual } from 'node:util';

const expectedUniqueIndexes = [
  { collection: 'rekhaslotinventories', key: { hospital: 1, date: 1, slotStart: 1, offsetMinutes: 1, departmentKey: 1 }, unique: true },
  { collection: 'patientfamilyaccesses', key: { patient: 1, familyUser: 1 }, unique: true },
  { collection: 'rekhabookings', key: { bookedBy: 1, idempotencyKey: 1 }, unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } },
  { collection: 'visitsteps', key: { eventId: 1 }, unique: true },
  { collection: 'rekhabookings', key: { status: 1, assignmentState: 1, capacityReservationState: 1, assignmentNextActionAt: 1 }, unique: false },
  { collection: 'rekhaassignmentoffers', key: { booking: 1, helper: 1 }, unique: true },
  { collection: 'rekhaassignmentoffers', key: { booking: 1, sequence: 1 }, unique: true },
  { collection: 'rekhaassignmentoffers', key: { booking: 1 }, unique: true, partialFilterExpression: { state: 'offered' } },
  { collection: 'rekhaassignmentoffers', key: { helper: 1, state: 1, expiresAt: 1 }, unique: false },
  { collection: 'rekhaoperationsalerts', key: { booking: 1, type: 1 }, unique: true },
  { collection: 'rekhaoperationsalerts', key: { occurredAt: -1 }, unique: false },
];
let readinessCache = { checkedAt: 0, missing: [] };
const readinessCacheMs = 10_000;

const sameKey = (left, right) => isDeepStrictEqual(left, right);

export const getMissingRekhaIndexes = async (db = mongoose.connection.db) => {
  const missing = [];
  for (const expected of expectedUniqueIndexes) {
    const { collection: collectionName, key } = expected;
    let indexes;
    try { indexes = await db.collection(collectionName).indexes(); }
    catch { missing.push(`${collectionName}:${Object.keys(key).join(',')}`); continue; }
    const matches = indexes.some((index) => Boolean(index.unique) === Boolean(expected.unique)
      && sameKey(index.key, key)
      && index.sparse !== true
      && index.expireAfterSeconds === undefined
      && index.collation === undefined
      && (expected.partialFilterExpression === undefined
        ? index.partialFilterExpression === undefined
        : sameKey(index.partialFilterExpression, expected.partialFilterExpression)));
    if (!matches) missing.push(`${collectionName}:${Object.keys(key).join(',')}`);
  }
  return missing;
};

export const assertRekhaIndexesReady = async () => {
  if (!mongoose.connection.db) throw new Error('MongoDB is not connected.');
  const now = Date.now();
  if (now - readinessCache.checkedAt >= readinessCacheMs) readinessCache = { checkedAt: now, missing: await getMissingRekhaIndexes() };
  const missing = readinessCache.missing;
  if (missing.length) {
  const error = new Error(`Rekha database indexes are missing: ${missing.join('; ')}. Run npm run migrate:rekha-indexes and npm run migrate:rekha-assignment-offers before enabling Rekha routes.`);
    error.code = 'REKHA_INDEXES_MISSING';
    throw error;
  }
  return true;
};

export const resetRekhaIndexReadinessCache = () => { readinessCache = { checkedAt: 0, missing: [] }; };
