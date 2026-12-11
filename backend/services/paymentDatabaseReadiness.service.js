import mongoose from 'mongoose';
import { matchesMongoIndexSpec } from '../utils/mongoIndexSpec.js';
import PricingConfig from '../models/PricingConfig.js';
import PricingConfigState from '../models/PricingConfigState.js';
import PricingAuditEvent from '../models/PricingAuditEvent.js';
import RekhaPayment from '../models/RekhaPayment.js';
import WebhookEvent from '../models/WebhookEvent.js';
import LedgerJournal from '../models/LedgerJournal.js';
import LedgerEntry from '../models/LedgerEntry.js';
import RefundOperation from '../models/RefundOperation.js';
import RekhaPaymentAuditEvent from '../models/RekhaPaymentAuditEvent.js';
import RefundAuditEvent from '../models/RefundAuditEvent.js';

export const REQUIRED_PAYMENT_INDEXES = Object.freeze([
  { collection: PricingConfig.collection.name, key: { version: 1 }, options: { unique: true, name: 'uq_pricing_config_version' } },
  { collection: PricingAuditEvent.collection.name, key: { pricingConfigVersion: 1 }, options: { unique: true, name: 'uq_pricing_audit_version' } },
  { collection: PricingAuditEvent.collection.name, key: { occurredAt: -1 }, options: { name: 'ix_pricing_audit_time' } },
  { collection: RekhaPayment.collection.name, key: { provider: 1, providerOrderId: 1 }, options: { unique: true, partialFilterExpression: { providerOrderId: { $type: 'string' } }, name: 'uq_rekha_payment_provider_order' } },
  { collection: RekhaPayment.collection.name, key: { provider: 1, providerPaymentId: 1 }, options: { unique: true, partialFilterExpression: { providerPaymentId: { $type: 'string' } }, name: 'uq_rekha_payment_provider_payment' } },
  { collection: RekhaPayment.collection.name, key: { provider: 1, providerReceipt: 1 }, options: { unique: true, partialFilterExpression: { providerReceipt: { $type: 'string' } }, name: 'uq_rekha_payment_provider_receipt' } },
  { collection: RekhaPayment.collection.name, key: { booking: 1, attempt: 1 }, options: { unique: true, name: 'uq_rekha_payment_booking_attempt' } },
  { collection: RekhaPayment.collection.name, key: { bookedBy: 1, idempotencyKey: 1 }, options: { unique: true, name: 'uq_rekha_payment_idempotency' } },
  { collection: RekhaPayment.collection.name, key: { booking: 1, state: 1 }, options: { name: 'ix_rekha_payment_booking_state' } },
  { collection: RekhaPayment.collection.name, key: { state: 1, orderCreationLeaseUntil: 1 }, options: { name: 'ix_rekha_payment_order_creation_lease' } },
  { collection: WebhookEvent.collection.name, key: { provider: 1, providerEnvironment: 1, eventId: 1 }, options: { unique: true, name: 'uq_webhook_provider_environment_event' } },
  { collection: WebhookEvent.collection.name, key: { processingState: 1, nextAttemptAt: 1, receivedAt: 1 }, options: { name: 'ix_webhook_delivery_queue' } },
  { collection: WebhookEvent.collection.name, key: { processingState: 1, nextAttemptAt: 1, receivedAt: 1, _id: 1 }, options: { name: 'ix_webhook_worker_claim' } },
  { collection: LedgerJournal.collection.name, key: { sourceKey: 1 }, options: { unique: true, name: 'uq_ledger_journal_source' } },
  { collection: LedgerJournal.collection.name, key: { sourceType: 1, sourceId: 1 }, options: { unique: true, name: 'uq_ledger_journal_business_event' } },
  { collection: LedgerJournal.collection.name, key: { booking: 1, postedAt: -1 }, options: { name: 'ix_ledger_journal_booking' } },
  { collection: LedgerEntry.collection.name, key: { journal: 1, lineNumber: 1 }, options: { unique: true, partialFilterExpression: { journal: { $exists: true } }, name: 'uq_ledger_entry_journal_line' } },
  { collection: LedgerEntry.collection.name, key: { account: 1, journal: 1 }, options: { name: 'ix_ledger_entry_account' } },
  { collection: RefundOperation.collection.name, key: { payment: 1, idempotencyKey: 1 }, options: { unique: true, name: 'uq_refund_payment_idempotency' } },
  { collection: RefundOperation.collection.name, key: { payment: 1, reason: 1 }, options: { unique: true, name: 'uq_refund_payment_reason' } },
  { collection: RefundOperation.collection.name, key: { determinationAuditEventId: 1 }, options: { unique: true, partialFilterExpression: { determinationAuditEventId: { $type: 'objectId' } }, name: 'uq_refund_determination_event' } },
  { collection: RefundOperation.collection.name, key: { providerRefundId: 1 }, options: { unique: true, partialFilterExpression: { providerRefundId: { $type: 'string' } }, name: 'uq_refund_provider_reference' } },
  { collection: RefundOperation.collection.name, key: { state: 1, updatedAt: 1 }, options: { name: 'ix_refund_reconciliation_queue' } },
  { collection: RefundOperation.collection.name, key: { state: 1, nextAttemptAt: 1, leaseUntil: 1, createdAt: 1 }, options: { name: 'ix_refund_worker_claim' } },
  { collection: RekhaPaymentAuditEvent.collection.name, key: { payment: 1, action: 1 }, options: { unique: true, name: 'uq_rekha_payment_audit_action' } },
  { collection: RefundAuditEvent.collection.name, key: { eventKey: 1 }, options: { unique: true, name: 'uq_refund_audit_event_key' } },
  { collection: RefundAuditEvent.collection.name, key: { refundOperation: 1, occurredAt: 1 }, options: { name: 'ix_refund_audit_operation_time' } },
]);

const paymentCollections = [
  PricingConfig, PricingConfigState, PricingAuditEvent, RekhaPayment, WebhookEvent,
  LedgerJournal, LedgerEntry, RefundOperation, RekhaPaymentAuditEvent, RefundAuditEvent,
].map((model) => model.collection.name).concat('rekhapaymentreadiness');
let cache = { checkedAt: 0, error: null };

export const getMissingPaymentIndexes = async (db = mongoose.connection.db) => {
  const missing = [];
  if (!db) return ['MongoDB is not connected.'];
  for (const expected of REQUIRED_PAYMENT_INDEXES) {
    let indexes;
    try { indexes = await db.collection(expected.collection).indexes(); }
    catch { missing.push(`${expected.collection}:${Object.keys(expected.key).join(',')}`); continue; }
    const found = indexes.some((index) => matchesMongoIndexSpec(index, expected));
    if (!found) missing.push(`${expected.collection}:${Object.keys(expected.key).join(',')}`);
  }
  return missing;
};

export const assertMongoTransactionCapability = async ({ connection = mongoose.connection } = {}) => {
  const db = connection.db;
  if (!db) throw Object.assign(new Error('MongoDB is not connected.'), { code: 'PAYMENT_DATABASE_NOT_READY' });
  const topology = await db.admin().command({ hello: 1 });
  const supportsTransactions = Boolean(topology.setName || topology.msg === 'isdbgrid')
    && topology.logicalSessionTimeoutMinutes !== undefined;
  if (!supportsTransactions) throw Object.assign(new Error('Payment infrastructure requires a MongoDB replica set or sharded cluster with sessions.'), { code: 'PAYMENT_TRANSACTIONS_UNAVAILABLE' });

  const readinessCollection = db.collection('rekhapaymentreadiness');
  const existing = await readinessCollection.findOne({ _id: 'phase3-payment-foundation' });
  if (!existing) throw Object.assign(new Error('Payment readiness probe is missing; run npm run migrate:rekha-payment-foundation.'), { code: 'PAYMENT_READINESS_PROBE_MISSING' });
  const session = await connection.startSession();
  try {
    await session.withTransaction(async () => {
      const result = await readinessCollection.updateOne(
        { _id: 'phase3-payment-foundation' }, { $inc: { probeSequence: 1 } }, { session },
      );
      if (result.matchedCount !== 1) throw new Error('Payment readiness probe document disappeared.');
    }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
  } catch (cause) {
    throw Object.assign(new Error('MongoDB transaction capability probe failed.', { cause }), { code: 'PAYMENT_TRANSACTIONS_UNAVAILABLE' });
  } finally { await session.endSession(); }
  return true;
};

const allowStandaloneDev = () => (
  String(process.env.REKHA_ALLOW_STANDALONE_DEV || '').trim().toLowerCase() === 'true'
  && process.env.NODE_ENV !== 'production'
  && process.env.APP_ENV !== 'production'
);

export const assertPaymentInfrastructureReady = async ({ force = false } = {}) => {
  if (!mongoose.connection.db) throw Object.assign(new Error('MongoDB is not connected.'), { code: 'PAYMENT_DATABASE_NOT_READY' });
  const now = Date.now();
  if (!force && now - cache.checkedAt < 5000) {
    if (cache.error) throw cache.error;
    return true;
  }
  try {
    for (const collection of paymentCollections) {
      const exists = await mongoose.connection.db.listCollections({ name: collection }, { nameOnly: true }).hasNext();
      if (!exists) throw Object.assign(new Error(`Required payment collection ${collection} is missing; run npm run migrate:rekha-payment-foundation.`), { code: 'PAYMENT_INDEXES_MISSING' });
    }
    const missing = await getMissingPaymentIndexes();
    if (missing.length) throw Object.assign(new Error(`Required payment indexes are missing: ${missing.join('; ')}. Run npm run migrate:rekha-payment-foundation.`), { code: 'PAYMENT_INDEXES_MISSING' });
    if (!allowStandaloneDev()) {
      await assertMongoTransactionCapability();
    }
    cache = { checkedAt: now, error: null };
    return true;
  } catch (error) {
    cache = { checkedAt: now, error };
    throw error;
  }
};

export const resetPaymentReadinessCache = () => { cache = { checkedAt: 0, error: null }; };
