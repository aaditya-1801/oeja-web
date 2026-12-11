import 'dotenv/config';
import mongoose from 'mongoose';
import VisitStep from '../models/VisitStep.js';

const run = async () => {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required.');
  await mongoose.connect(process.env.MONGO_URI, { autoIndex: false });
  const invalidEventIds = await VisitStep.collection.countDocuments({ eventId: { $not: { $type: 'string' } } });
  if (invalidEventIds) throw new Error(`${invalidEventIds} VisitStep records have missing or invalid eventId values; reconcile manually before migration.`);
  const duplicates = await VisitStep.collection.aggregate([
    { $group: { _id: '$eventId', count: { $sum: 1 } } },
    { $match: { count: { $gt: 1 } } },
    { $limit: 1 },
  ]).toArray();
  if (duplicates.length) throw new Error('Duplicate VisitStep event IDs exist; inspect and reconcile manually before migration.');
  await VisitStep.createIndexes();
  const indexes = await VisitStep.collection.indexes();
  if (!indexes.some((index) => index.unique === true && index.key?.eventId === 1)) {
    throw new Error('VisitStep unique event index was not installed.');
  }
  console.info('VisitStep indexes created and verified; no records were changed.');
};

run().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => mongoose.disconnect());
