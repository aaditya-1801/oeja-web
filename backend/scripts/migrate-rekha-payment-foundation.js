import 'dotenv/config';
import mongoose from 'mongoose';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { REQUIRED_PAYMENT_INDEXES, assertMongoTransactionCapability, resetPaymentReadinessCache } from '../services/paymentDatabaseReadiness.service.js';
import { initializePricingDefaults } from '../services/rekhaPricing.service.js';
import PricingConfigState from '../models/PricingConfigState.js';
import { inspectExistingPaymentFoundation } from '../services/rekhaPaymentMigrationPreflight.service.js';

const collectionNames = [
  'pricingconfigs', 'pricingconfigstates', 'pricingauditevents', 'rekhapayments', 'webhookevents',
  'ledgerjournals', 'ledgerentries', 'refundoperations', 'refundauditevents', 'rekhapaymentreadiness', 'rekhapaymentauditevents',
];

const ensureCollection = async (db, name) => {
  try { await db.createCollection(name); }
  catch (error) { if (error.code !== 48 && error.codeName !== 'NamespaceExists') throw error; }
};

export const migrateRekhaPaymentFoundation = async ({ db = mongoose.connection.db } = {}) => {
  if (!db) throw new Error('Connect MongoDB before running the payment foundation migration.');
  const topology = await db.admin().command({ hello: 1 });
  const hasTransactions = Boolean(topology.setName || topology.msg === 'isdbgrid')
    && topology.logicalSessionTimeoutMinutes !== undefined;
  const allowStandaloneDev = String(process.env.REKHA_ALLOW_STANDALONE_DEV || '').trim().toLowerCase() === 'true'
    && process.env.NODE_ENV !== 'production'
    && process.env.APP_ENV !== 'production';
  if (!hasTransactions && !allowStandaloneDev) {
    throw new Error('Payment foundation migration requires a MongoDB replica set or sharded cluster with transactions.');
  }
  const preflight = await inspectExistingPaymentFoundation({ db });
  if (!preflight.ok) {
    const error = new Error(`Payment foundation preflight found ${preflight.issues.length} incompatibility issue(s); no migration writes were performed.`);
    error.code = 'PAYMENT_MIGRATION_PREFLIGHT_FAILED';
    error.issues = preflight.issues;
    throw error;
  }
  for (const name of collectionNames) await ensureCollection(db, name);
  for (const index of REQUIRED_PAYMENT_INDEXES) {
    await db.collection(index.collection).createIndex(index.key, index.options);
  }
  await db.collection('rekhapaymentreadiness').updateOne(
    { _id: 'phase3-payment-foundation' }, { $setOnInsert: { probeSequence: 0 } }, { upsert: true },
  );

  if (hasTransactions) {
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        await initializePricingDefaults({ session });
      }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
    } finally { await session.endSession(); }
    resetPaymentReadinessCache();
    await assertMongoTransactionCapability();
  } else {
    await initializePricingDefaults();
    resetPaymentReadinessCache();
  }
  const state = await PricingConfigState.findById('rekha-pricing').lean();
  return { indexesInstalled: REQUIRED_PAYMENT_INDEXES.length, currentPricingVersion: state?.currentVersion || null };
};

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required.');
  await mongoose.connect(process.env.MONGO_URI);
  try {
    const result = await migrateRekhaPaymentFoundation();
    console.info(`Rekha payment foundation ready: ${result.indexesInstalled} indexes; pricing version ${result.currentPricingVersion}.`);
  } finally { await mongoose.disconnect(); }
}
