import { isDeepStrictEqual } from 'node:util';
import { REQUIRED_PAYMENT_INDEXES } from './paymentDatabaseReadiness.service.js';
import { LEDGER_SOURCE_TYPES } from '../utils/ledgerIdentity.js';
import { matchesMongoIndexSpec } from '../utils/mongoIndexSpec.js';

const COLLECTIONS = Object.freeze([
  'pricingconfigs', 'pricingconfigstates', 'pricingauditevents', 'rekhapayments', 'webhookevents',
  'ledgerjournals', 'ledgerentries', 'refundoperations', 'refundauditevents', 'rekhapaymentreadiness', 'rekhapaymentauditevents',
]);
const PROVIDERS = new Set(['razorpay']);
const PAYMENT_STATES = new Set(['order_pending', 'order_created', 'authorized', 'captured', 'failed', 'refund_pending', 'partially_refunded', 'refunded', 'reconciliation_required']);
const WEBHOOK_STATES = new Set(['received', 'processing', 'processed', 'retry', 'dead_letter']);
const REFUND_STATES = new Set(['queued', 'submitting', 'provider_pending', 'unknown_reconcile', 'succeeded', 'failed']);
const REFUND_REASONS = new Set([
  'cancellation_early', 'cancellation_late', 'cancellation_before_lock',
  'cancellation_after_lock', 'ops_emergency_waiver', 'fake_qr_refund_first',
  'helper_no_show', 'paid_unfulfilled',
]);
const PRICE_COMPONENT_CODES = new Set([
  'REKHA_HALF', 'REKHA_FULL', 'REKHA_HOURLY_UPFRONT',
  'REKHA_HOURLY_BALANCE', 'REKHA_ADDON', 'REKHA_TRIP_PROTECTION',
]);
const LEDGER_ACCOUNTS = new Set(['RAZORPAY_CLEARING', 'CUSTOMER_FUNDS_HELD', 'HELPER_PAYABLE', 'PLATFORM_COMMISSION_REVENUE', 'PROVIDER_FEE_EXPENSE', 'CUSTOMER_REFUND_PAYABLE', 'HELPER_RECOVERABLE', 'BANK_SETTLEMENT']);
const SCAN_LEDGER_CATEGORIES = new Set(['payment_received', 'refund_issued', 'reviewer_payout', 'platform_fee']);
const integerAtLeast = (value, minimum) => Number.isSafeInteger(value) && value >= minimum;
const nonBlank = (value) => typeof value === 'string' && value.trim().length > 0;
const addIssue = (issues, collection, code, documentId = undefined) => {
  if (issues.length < 500) issues.push({ collection, code, ...(documentId ? { documentId: String(documentId) } : {}) });
};

const validateDocuments = async (db, issues) => {
  const versions = new Set();
  const auditVersions = new Set();
  const pricingStates = [];
  const journals = new Map();
  const entriesByJournal = new Map();

  for (const name of COLLECTIONS) {
    const exists = await db.listCollections({ name }, { nameOnly: true }).hasNext();
    if (!exists) continue;
    for await (const doc of db.collection(name).find({})) {
      const invalid = (code) => addIssue(issues, name, code, doc._id);
      switch (name) {
        case 'pricingconfigs': {
          if (!integerAtLeast(doc.version, 1) || !doc.pricesPaise || !['REKHA_HALF', 'REKHA_FULL', 'REKHA_EXTRA_30'].every((key) => integerAtLeast(doc.pricesPaise[key], 1)) || doc.currency !== 'INR' || !integerAtLeast(doc.refundPolicy?.version, 1) || doc.refundPolicy?.cancellationAtLeastSixHoursPercent !== 100 || doc.refundPolicy?.cancellationInsideSixHoursPercent !== 50 || doc.refundPolicy?.helperNoShowPercent !== 100 || doc.refundPolicy?.paidUnfulfilledPercent !== 100) invalid('invalid_pricing_config');
          if (versions.has(doc.version)) invalid('duplicate_pricing_version');
          versions.add(doc.version);
          if (doc.helperCommission && (!['percentage_basis_points', 'fixed_paise'].includes(doc.helperCommission.basis) || !integerAtLeast(doc.helperCommission.value, 0) || (doc.helperCommission.basis === 'percentage_basis_points' && doc.helperCommission.value > 10000))) invalid('invalid_commission_config');
          break;
        }
        case 'pricingconfigstates':
          if (doc._id !== 'rekha-pricing' || !integerAtLeast(doc.currentVersion, 1)) invalid('invalid_pricing_head');
          pricingStates.push(doc);
          break;
        case 'pricingauditevents':
          if (!integerAtLeast(doc.pricingConfigVersion, 1) || !['ADMIN', 'SYSTEM'].includes(doc.actorType) || !['PRICING_INITIALIZED', 'PRICING_PUBLISHED'].includes(doc.action) || !nonBlank(doc.requestId) || (doc.action === 'PRICING_PUBLISHED' && (doc.actorType !== 'ADMIN' || !doc.adminActorId))) invalid('invalid_pricing_audit_event');
          if (auditVersions.has(doc.pricingConfigVersion)) invalid('duplicate_pricing_audit_version');
          auditVersions.add(doc.pricingConfigVersion);
          break;
        case 'rekhapayments':
          if (!doc.booking || !doc.bookedBy || !integerAtLeast(doc.attempt, 1) || !nonBlank(doc.idempotencyKey) || !integerAtLeast(doc.amountPaise, 1) || doc.currency !== 'INR' || !integerAtLeast(doc.pricingConfigVersion, 1) || !PROVIDERS.has(doc.provider) || !['test', 'live'].includes(doc.providerEnvironment) || !PAYMENT_STATES.has(doc.state)) invalid('invalid_payment_record');
          if (doc.captureState != null && !['pending', 'authorized', 'captured', 'failed'].includes(doc.captureState)) invalid('invalid_payment_capture_state');
          if (!integerAtLeast(doc.capturedAmountPaise ?? 0, 0) || !integerAtLeast(doc.refundedAmountPaise ?? 0, 0) || !integerAtLeast(doc.refundReservedAmountPaise ?? 0, 0) || (doc.capturedAmountPaise ?? 0) > doc.amountPaise || (doc.refundedAmountPaise ?? 0) + (doc.refundReservedAmountPaise ?? 0) > (doc.capturedAmountPaise ?? 0)) invalid('invalid_payment_amount_state');
          if (!Array.isArray(doc.priceComponents) || doc.priceComponents.length === 0 || doc.priceComponents.some((component) => !component || !PRICE_COMPONENT_CODES.has(component.code) || !integerAtLeast(component.amountPaise, 1)) || doc.priceComponents.reduce((total, component) => total + (component?.amountPaise || 0), 0) !== doc.amountPaise) invalid('invalid_payment_price_components');
          for (const field of ['providerOrderId', 'providerPaymentId', 'providerReceipt']) if (doc[field] != null && !nonBlank(doc[field])) invalid(`blank_${field}`);
          break;
        case 'webhookevents':
          if (!PROVIDERS.has(doc.provider) || !['test', 'live'].includes(doc.providerEnvironment) || !nonBlank(doc.eventId) || !nonBlank(doc.eventType) || !/^[a-f0-9]{64}$/.test(doc.payloadHash || '') || !WEBHOOK_STATES.has(doc.processingState) || !integerAtLeast(doc.attempts ?? 0, 0)) invalid('invalid_webhook_event');
          if (doc.paymentData && ((doc.paymentData.amountPaise != null && !integerAtLeast(doc.paymentData.amountPaise, 1)) || ['paymentId', 'orderId', 'currency'].some((field) => doc.paymentData[field] != null && !nonBlank(doc.paymentData[field])))) invalid('invalid_webhook_payment_data');
          break;
        case 'ledgerjournals':
          if (!LEDGER_SOURCE_TYPES.includes(doc.sourceType) || !nonBlank(doc.sourceId) || !nonBlank(doc.sourceKey) || !integerAtLeast(doc.amountPaise, 1) || !integerAtLeast(doc.lineCount, 2) || doc.currency !== 'INR' || doc.state !== 'posted') invalid('invalid_ledger_journal');
          const businessIdentity = `${doc.sourceType}\u0000${doc.sourceId.trim()}`;
          if (journals.has(businessIdentity)) invalid('duplicate_ledger_business_event');
          journals.set(businessIdentity, doc);
          entriesByJournal.set(String(doc._id), { count: 0, debit: 0, credit: 0, lines: [] });
          break;
        case 'ledgerentries': {
          // OejaScan shares the ledgerentries collection with transactionId/category/amount rows (no journal field).
          if (!doc.journal && nonBlank(doc.transactionId) && SCAN_LEDGER_CATEGORIES.has(doc.category)) {
            break;
          }
          if (!doc.journal || !integerAtLeast(doc.lineNumber, 1) || !LEDGER_ACCOUNTS.has(doc.account) || !['debit', 'credit'].includes(doc.side) || !integerAtLeast(doc.amountPaise, 1) || doc.currency !== 'INR') invalid('invalid_ledger_entry');
          const aggregate = entriesByJournal.get(String(doc.journal));
          if (!aggregate) { invalid('orphan_ledger_entry'); break; }
          aggregate.count += 1;
          aggregate[doc.side] += doc.amountPaise;
          aggregate.lines.push({ side: doc.side, account: doc.account });
          break;
        }
        case 'refundoperations':
          if (!doc.payment || !doc.booking || !nonBlank(doc.idempotencyKey) || !integerAtLeast(doc.amountPaise, 1) || doc.currency !== 'INR' || !integerAtLeast(doc.policyVersion, 1) || !REFUND_REASONS.has(doc.reason) || !REFUND_STATES.has(doc.state)) invalid('invalid_refund_record');
          if (!integerAtLeast(doc.attempts ?? 0, 0) || (doc.providerRefundStatus != null && !['pending', 'processed', 'failed'].includes(doc.providerRefundStatus))) invalid('invalid_refund_execution_state');
          if (['helper_no_show', 'paid_unfulfilled'].includes(doc.reason) && !doc.determinationAuditEventId) invalid('refund_missing_operational_determination');
          if (doc.providerRefundId != null && !nonBlank(doc.providerRefundId)) invalid('blank_provider_refund_id');
          break;
        case 'refundauditevents':
          if (!doc.refundOperation || !doc.payment || !doc.booking || !nonBlank(doc.eventKey) || !nonBlank(doc.requestId) || !integerAtLeast(doc.attempt, 0) || !integerAtLeast(doc.amountPaise, 1) || !['CLAIMED', 'RECONCILIATION_CLAIMED', 'PROVIDER_ACCEPTED', 'RETRY_SCHEDULED', 'COMPLETED', 'FAILED', 'STATUS_RECONCILED'].includes(doc.action)) invalid('invalid_refund_audit_event');
          if (doc.providerRefundId != null && !nonBlank(doc.providerRefundId)) invalid('blank_refund_audit_provider_reference');
          break;
        case 'rekhapaymentauditevents':
          if (!doc.payment || !doc.booking || !['LATE_CAPTURE_REFUND_DETERMINED', 'ASSIGNMENT_EXHAUSTED_REFUND_DETERMINED', 'CANCELLATION_REFUND_DETERMINED'].includes(doc.action) || !nonBlank(doc.requestId) || !integerAtLeast(doc.amountPaise, 1)) invalid('invalid_rekha_payment_audit_event');
          break;
        case 'rekhapaymentreadiness':
          if (doc._id !== 'phase3-payment-foundation' || !integerAtLeast(doc.probeSequence, 0)) invalid('invalid_readiness_probe');
          break;
        default:
          break;
      }
    }
  }

  for (const state of pricingStates) if (!versions.has(state.currentVersion)) addIssue(issues, 'pricingconfigstates', 'pricing_head_references_missing_version', state._id);
  if (versions.size && !pricingStates.length) addIssue(issues, 'pricingconfigstates', 'pricing_configs_exist_without_active_head');
  for (const version of versions) if (!auditVersions.has(version)) addIssue(issues, 'pricingauditevents', 'pricing_version_missing_audit_event', version);
  for (const version of auditVersions) if (!versions.has(version)) addIssue(issues, 'pricingauditevents', 'audit_event_references_missing_pricing_version', version);

  for (const journal of journals.values()) {
    const totals = entriesByJournal.get(String(journal._id));
    if (totals.count !== journal.lineCount || totals.count < 2 || totals.debit !== totals.credit || totals.debit !== journal.amountPaise) {
      addIssue(issues, 'ledgerjournals', 'journal_entry_count_or_balance_mismatch', journal._id);
    }
    if (journal.sourceType === 'payment_capture' && totals.count !== 2) addIssue(issues, 'ledgerjournals', 'capture_journal_must_have_two_entries', journal._id);
    if (journal.sourceType === 'payment_capture' && !(totals.lines.some((line) => line.side === 'debit' && line.account === 'RAZORPAY_CLEARING') && totals.lines.some((line) => line.side === 'credit' && line.account === 'CUSTOMER_FUNDS_HELD'))) addIssue(issues, 'ledgerjournals', 'capture_journal_accounts_invalid', journal._id);
  }
};

const validateIndexesAndDuplicates = async (db, issues) => {
  for (const expected of REQUIRED_PAYMENT_INDEXES) {
    const exists = await db.listCollections({ name: expected.collection }, { nameOnly: true }).hasNext();
    if (!exists) continue;
    const collection = db.collection(expected.collection);
    const actualIndexes = await collection.indexes();
    const matching = actualIndexes.find((index) => index.name === expected.options.name || isDeepStrictEqual(index.key, expected.key));
    if (matching) {
      const exact = matchesMongoIndexSpec(matching, expected);
      if (!exact) addIssue(issues, expected.collection, `index_conflict_${expected.options.name}`);
    }
    if (expected.options.unique) {
      const match = expected.options.partialFilterExpression || {};
      const group = Object.fromEntries(Object.keys(expected.key).map((field) => [field, `$${field}`]));
      const duplicate = await collection.aggregate([
        { $match: match },
        { $group: { _id: group, count: { $sum: 1 } } },
        { $match: { count: { $gt: 1 } } },
        { $limit: 1 },
      ], { allowDiskUse: true }).hasNext();
      if (duplicate) addIssue(issues, expected.collection, `duplicate_values_for_${expected.options.name}`);
    }
  }
};

export const inspectExistingPaymentFoundation = async ({ db } = {}) => {
  if (!db) throw new Error('A connected MongoDB database is required for payment preflight.');
  const issues = [];
  await validateDocuments(db, issues);
  await validateIndexesAndDuplicates(db, issues);
  const collectionsChecked = [];
  for (const name of COLLECTIONS) if (await db.listCollections({ name }, { nameOnly: true }).hasNext()) collectionsChecked.push(name);
  return { ok: issues.length === 0, collectionsChecked, issues };
};
