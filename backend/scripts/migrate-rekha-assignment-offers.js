import 'dotenv/config';
import mongoose from 'mongoose';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import RekhaAssignmentOffer from '../models/RekhaAssignmentOffer.js';
import RekhaOperationsAlert from '../models/RekhaOperationsAlert.js';
import RekhaBooking from '../models/RekhaBooking.js';
import RekhaPayment from '../models/RekhaPayment.js';
import { resetRekhaIndexReadinessCache, getMissingRekhaIndexes } from '../services/rekhaDatabaseReadiness.service.js';

const createIndexIfAbsent = async (collection, key, options) => {
  const indexes = await collection.indexes().catch((error) => {
    if (error.code === 26 || error.codeName === 'NamespaceNotFound') return [];
    throw error;
  });
  const existing = indexes.find((index) => JSON.stringify(index.key) === JSON.stringify(key));
  if (existing) {
    const sameUnique = Boolean(existing.unique) === Boolean(options.unique);
    const samePartial = JSON.stringify(existing.partialFilterExpression || null) === JSON.stringify(options.partialFilterExpression || null);
    if (!sameUnique || !samePartial) throw new Error(`Existing index ${existing.name} on ${collection.collectionName} conflicts with the required assignment index; reconcile manually.`);
    return false;
  }
  await collection.createIndex(key, options);
  return true;
};

const assertNoDuplicate = async (collection, groupId, description, match = {}) => {
  const duplicate = await collection.aggregate([
    { $match: match },
    { $group: { _id: groupId, count: { $sum: 1 } } },
    { $match: { count: { $gt: 1 } } }, { $limit: 1 },
  ]).next();
  if (duplicate) throw new Error(`Assignment migration preflight found duplicate ${description}; no migration changes were made.`);
};

export const migrateRekhaAssignmentOffers = async ({ db = mongoose.connection.db } = {}) => {
  if (!db) throw new Error('Connect MongoDB before running the Rekha assignment-offer migration.');
  const topology = await db.admin().command({ hello: 1 });
  const hasTransactions = Boolean(topology.setName || topology.msg === 'isdbgrid')
    && topology.logicalSessionTimeoutMinutes !== undefined;
  const allowStandaloneDev = String(process.env.REKHA_ALLOW_STANDALONE_DEV || '').trim().toLowerCase() === 'true'
    && process.env.NODE_ENV !== 'production'
    && process.env.APP_ENV !== 'production';
  if (!hasTransactions && !allowStandaloneDev) {
    throw new Error('Rekha assignment offers require MongoDB replica-set or sharded-cluster transaction support.');
  }

  const offerCollection = db.collection(RekhaAssignmentOffer.collection.name);
  const alertCollection = db.collection(RekhaOperationsAlert.collection.name);
  await assertNoDuplicate(offerCollection, { booking: '$booking', helper: '$helper' }, 'booking/helper offers');
  await assertNoDuplicate(offerCollection, { booking: '$booking', sequence: '$sequence' }, 'booking/offer sequence');
  await assertNoDuplicate(offerCollection, '$booking', 'active offers per booking', { state: 'offered' });
  await assertNoDuplicate(alertCollection, { booking: '$booking', type: '$type' }, 'booking operations alerts');

  const requiredIndexes = [
    [RekhaBooking.collection.name, { status: 1, assignmentState: 1, capacityReservationState: 1, assignmentNextActionAt: 1 }, { name: 'ix_rekha_assignment_queue' }],
    [RekhaAssignmentOffer.collection.name, { booking: 1, helper: 1 }, { unique: true, name: 'uq_rekha_offer_booking_helper' }],
    [RekhaAssignmentOffer.collection.name, { booking: 1, sequence: 1 }, { unique: true, name: 'uq_rekha_offer_booking_sequence' }],
    [RekhaAssignmentOffer.collection.name, { booking: 1 }, { unique: true, partialFilterExpression: { state: 'offered' }, name: 'uq_rekha_offer_active_booking' }],
    [RekhaAssignmentOffer.collection.name, { helper: 1, state: 1, expiresAt: 1 }, { name: 'ix_rekha_offer_helper_active' }],
    [RekhaOperationsAlert.collection.name, { booking: 1, type: 1 }, { unique: true, name: 'uq_rekha_ops_alert_booking_type' }],
    [RekhaOperationsAlert.collection.name, { occurredAt: -1 }, { name: 'ix_rekha_ops_alert_time' }],
  ];
  let installed = 0;
  for (const [collectionName, key, options] of requiredIndexes) {
    if (await createIndexIfAbsent(db.collection(collectionName), key, options)) installed += 1;
  }

  // Safely enqueue only legacy confirmed bookings with an authoritative captured
  // Rekha payment. Unpaid/manual records and all historical booking fields remain unchanged.
  let backfilled = 0;
  const backfillCapturedBookings = async (session) => {
    const opts = session ? { session } : {};
    const captured = await RekhaPayment.collection.find({ state: 'captured', captureState: 'captured' }, { projection: { booking: 1 }, ...opts }).toArray();
    const bookingIds = [...new Map(captured.map(({ booking }) => [booking?.toString(), booking])).values()].filter(Boolean);
    for (const bookingId of bookingIds) {
      const result = await RekhaBooking.collection.updateOne({
        _id: bookingId, status: 'confirmed', capacityReservationState: 'held',
        helper: null, visitStatus: { $in: ['unassigned', null] },
        $or: [{ assignmentState: 'not_started' }, { assignmentState: { $exists: false } }],
      }, { $set: {
        assignmentState: 'pending', assignmentOfferCount: 0,
        activeAssignmentOffer: null, assignmentNextActionAt: new Date(),
        assignmentRequestId: `assignment-migration:${bookingId}`,
      } }, opts);
      backfilled += result.modifiedCount;
    }
  };

  if (hasTransactions) {
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        await backfillCapturedBookings(session);
      }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
    } finally { await session.endSession(); }
  } else {
    await backfillCapturedBookings(undefined);
  }

  resetRekhaIndexReadinessCache();
  const missing = await getMissingRekhaIndexes(db);
  if (missing.length) throw new Error(`Assignment indexes are still missing: ${missing.join('; ')}.`);
  return { indexesInstalled: installed, capturedBookingsQueued: backfilled };
};

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required.');
  await mongoose.connect(process.env.MONGO_URI);
  try {
    const result = await migrateRekhaAssignmentOffers();
    console.info(`Rekha assignment offers ready: ${result.indexesInstalled} indexes installed; ${result.capturedBookingsQueued} already-captured bookings queued.`);
  } finally { await mongoose.disconnect(); }
}
