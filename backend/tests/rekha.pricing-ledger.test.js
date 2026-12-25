import test from 'node:test';
import assert from 'node:assert/strict';
import PricingConfig from '../models/PricingConfig.js';
import RekhaBooking from '../models/RekhaBooking.js';
import RekhaPayment from '../models/RekhaPayment.js';
import WebhookEvent from '../models/WebhookEvent.js';
import LedgerJournal from '../models/LedgerJournal.js';
import RefundOperation from '../models/RefundOperation.js';
import { calculateFinalTripBill, createHourlyBookingPriceSnapshot, createBookingPriceSnapshot, INITIAL_REKHA_PRICES_PAISE, isBookingPaymentEligible, REKHA_REFUND_POLICY_V1, toPublicPricing } from '../services/rekhaPricing.service.js';
import { validateBalancedJournal } from '../services/ledger.service.js';
import { assertMongoTransactionCapability, getMissingPaymentIndexes, REQUIRED_PAYMENT_INDEXES } from '../services/paymentDatabaseReadiness.service.js';
import { publishPricingSchema } from '../validations/rekhaPricing.validation.js';
import { canonicalLedgerIdentity } from '../utils/ledgerIdentity.js';

test('initial Rekha prices are integer paise and public extra-time price is not selectable', () => {
  assert.deepEqual(INITIAL_REKHA_PRICES_PAISE, { REKHA_HALF: 14900, REKHA_FULL: 24900, REKHA_EXTRA_30: 4000 });
  const publicPrice = toPublicPricing({ version: 3, pricesPaise: INITIAL_REKHA_PRICES_PAISE, refundPolicy: REKHA_REFUND_POLICY_V1 });
  assert.equal(publicPrice.components.REKHA_EXTRA_30.amountPaise, 4000);
  assert.equal(publicPrice.components.REKHA_EXTRA_30.availableForBooking, false);
});

test('booking price snapshots use only the selected duration component and integer paise', async () => {
  const snapshot = await createBookingPriceSnapshot('full_day', {
    getCurrent: async () => ({ version: 7, pricesPaise: { ...INITIAL_REKHA_PRICES_PAISE, REKHA_FULL: 25123 }, refundPolicy: { version: 2 } }),
  });
  assert.deepEqual(snapshot, {
    pricingConfigVersion: 7,
    pricingModel: 'package',
    components: [{ code: 'REKHA_FULL', label: 'Full-day hospital visit', amountPaise: 25123 }],
    totalAmountPaise: 25123,
    currency: 'INR',
    refundPolicyVersion: 2,
  });
  await assert.rejects(createBookingPriceSnapshot('extra_30'), { code: 'REKHA_PRICE_UNAVAILABLE' });
});

test('fixed packages keep their saved total and hourly service fees add up to the quote', async () => {
  const startAt = new Date('2030-01-10T03:30:00Z');
  for (const [capacity, amount] of [[3.5, 14900], [8, 24900]]) {
    const bill = calculateFinalTripBill({ bookedHours: capacity, startedAt: startAt,
      endedAt: new Date(startAt.getTime() + 9 * 3600000), packageFeePaise: amount,
      upfrontPaidPaise: amount, includeTripProtectionFee: false });
    assert.equal(bill.totalAmountPaise, amount);
    assert.equal(bill.billableMinutes, capacity * 60);
    assert.equal(bill.balanceDuePaise, 0);
  }
  const { snapshot, quote } = await createHourlyBookingPriceSnapshot({ startAt, expectedHours: 5,
    serviceType: 'report_pickup', addons: ['park_walk'], getCurrent: async () => null });
  assert.equal(snapshot.totalAmountPaise, quote.upfrontTotalPaise);
  assert.equal(snapshot.estimatedFullTotalPaise, quote.estimatedFullTotalPaise);
  assert.equal(snapshot.components.reduce((sum, line) => sum + line.amountPaise, 0), quote.upfrontTotalPaise);
  assert.deepEqual(snapshot.components.filter(line => line.code === 'REKHA_ADDON').map(line => line.label),
    quote.addons.filter(addon => addon.amountPaise > 0).map(addon => addon.label));
});

test('legacy bookings without snapshots and non-held bookings are not payment-eligible', () => {
  assert.equal(isBookingPaymentEligible({ status: 'pending_payment', capacityReservationState: 'held', expiresAt: new Date(Date.now() + 60_000) }), false);
  assert.equal(isBookingPaymentEligible({ priceSnapshot: { totalAmountPaise: 14900 }, status: 'pending_payment', capacityReservationState: 'released', expiresAt: new Date(Date.now() + 60_000) }), false);
  assert.equal(isBookingPaymentEligible({ priceSnapshot: { totalAmountPaise: 14900 }, status: 'pending_payment', capacityReservationState: 'held', expiresAt: new Date(Date.now() + 60_000) }), true);
});

test('pricing payload requires all configured integer-paise values and rejects client monetary extras', () => {
  const payload = { expectedVersion: 1, pricesPaise: INITIAL_REKHA_PRICES_PAISE };
  assert.equal(publishPricingSchema.validate(payload).error, undefined);
  assert.ok(publishPricingSchema.validate({ ...payload, amount: 1 }).error);
  assert.ok(publishPricingSchema.validate({ ...payload, pricesPaise: { ...payload.pricesPaise, REKHA_HALF: 149.5 } }).error);
  assert.ok(publishPricingSchema.validate({ ...payload, pricesPaise: { ...payload.pricesPaise, REKHA_HALF: 0 } }).error);
});

test('pricing configuration, payment, webhook, refund and journal references are unique', () => {
  const hasUnique = (model, key) => model.schema.indexes().some(([candidate, options]) => options.unique && JSON.stringify(candidate) === JSON.stringify(key));
  assert.ok(hasUnique(PricingConfig, { version: 1 }));
  assert.ok(hasUnique(RekhaPayment, { provider: 1, providerOrderId: 1 }));
  assert.ok(hasUnique(RekhaPayment, { provider: 1, providerPaymentId: 1 }));
  assert.ok(hasUnique(WebhookEvent, { provider: 1, providerEnvironment: 1, eventId: 1 }));
  assert.ok(hasUnique(RefundOperation, { payment: 1, idempotencyKey: 1 }));
  assert.ok(hasUnique(LedgerJournal, { sourceKey: 1 }));
  assert.ok(REQUIRED_PAYMENT_INDEXES.length >= 15);
});

test('ledger validates balanced integer-paise journals and exact two-line capture structure', () => {
  const capture = {
    sourceType: 'payment_capture', amountPaise: 14900,
    entries: [
      { account: 'RAZORPAY_CLEARING', side: 'debit', amountPaise: 14900 },
      { account: 'CUSTOMER_FUNDS_HELD', side: 'credit', amountPaise: 14900 },
    ],
  };
  assert.equal(validateBalancedJournal(capture), true);
  assert.throws(() => validateBalancedJournal({ ...capture, entries: [...capture.entries, { account: 'HELPER_PAYABLE', side: 'credit', amountPaise: 1 }] }), /exactly two/);
  assert.throws(() => validateBalancedJournal({ sourceType: 'allocation', amountPaise: 14900, entries: [{ ...capture.entries[0], amountPaise: 14901 }, capture.entries[1]] }), /balance/);
  assert.throws(() => validateBalancedJournal({ sourceType: 'allocation', amountPaise: 14900, entries: [{ ...capture.entries[0], amountPaise: 14900.5 }, capture.entries[1]] }), /integer paise/);
});

test('booking price snapshot paths are schema-immutable and optional for legacy compatibility', () => {
  const path = RekhaBooking.schema.path('priceSnapshot');
  assert.equal(path.options.immutable, true);
  assert.equal(path.options.required, false);
  const paymentAmount = RekhaPayment.schema.path('amountPaise');
  assert.equal(paymentAmount.options.immutable, true);
  assert.equal(LedgerJournal.schema.options.autoIndex, false);
});

test('no-show and unfulfilled refund records require an audited determination', async () => {
  const operation = new RefundOperation({
    payment: '507f1f77bcf86cd799439011', booking: '507f1f77bcf86cd799439012',
    idempotencyKey: 'refund-policy-test', amountPaise: 100, policyVersion: 1, reason: 'helper_no_show',
  });
  await assert.rejects(operation.validate(), /audited operational determination/);
});

test('capture journal model rejects a line count other than exactly two', async () => {
  const journal = new LedgerJournal({
    sourceKey: 'unit-capture-line-count', sourceType: 'payment_capture', sourceId: 'synthetic-test',
    amountPaise: 100, lineCount: 3,
  });
  await assert.rejects(journal.validate(), /exactly two entries/);
});

test('ledger business identity is canonical, deterministic, and rejects blank identifiers', () => {
  const first = canonicalLedgerIdentity({ sourceType: 'payment_capture', sourceId: ' payment-123 ' });
  const second = canonicalLedgerIdentity({ sourceType: 'payment_capture', sourceId: 'payment-123' });
  assert.deepEqual(first, second);
  assert.match(first.sourceKey, /^ledger:payment_capture:/);
  assert.throws(() => canonicalLedgerIdentity({ sourceType: 'payment_capture', sourceId: '   ' }), /source ID/);
  assert.throws(() => canonicalLedgerIdentity({ sourceType: 'unknown', sourceId: 'id' }), /source type/);
});

test('provider identifiers allow null/missing but reject empty and whitespace-only values', async () => {
  const validPayment = {
    booking: '507f1f77bcf86cd799439011', bookedBy: '507f1f77bcf86cd799439012', attempt: 1,
    idempotencyKey: 'provider-validation-test', amountPaise: 1, pricingConfigVersion: 1,
    priceComponents: [{ code: 'REKHA_HALF', amountPaise: 1 }], providerEnvironment: 'test',
  };
  await new RekhaPayment(validPayment).validate();
  await new RekhaPayment({ ...validPayment, providerOrderId: null, providerPaymentId: null }).validate();
  await assert.rejects(new RekhaPayment({ ...validPayment, providerOrderId: '' }).validate());
  await assert.rejects(new RekhaPayment({ ...validPayment, providerPaymentId: '   ' }).validate());
  const validRefund = {
    payment: '507f1f77bcf86cd799439011', booking: '507f1f77bcf86cd799439012',
    idempotencyKey: 'refund-provider-validation', amountPaise: 1, policyVersion: 1, reason: 'cancellation_early',
  };
  await new RefundOperation(validRefund).validate();
  await new RefundOperation({ ...validRefund, providerRefundId: null }).validate();
  await assert.rejects(new RefundOperation({ ...validRefund, providerRefundId: '  ' }).validate());
});

test('customer payment amounts and price snapshots must be positive integer paise', async () => {
  const zeroPayment = new RekhaPayment({
    booking: '507f1f77bcf86cd799439011', bookedBy: '507f1f77bcf86cd799439012', attempt: 1,
    idempotencyKey: 'zero-payment-validation', amountPaise: 0, pricingConfigVersion: 1,
    priceComponents: [{ code: 'REKHA_HALF', amountPaise: 1 }], providerEnvironment: 'test',
  });
  await assert.rejects(zeroPayment.validate());
  await assert.rejects(createBookingPriceSnapshot('half_day', {
    getCurrent: async () => ({ version: 1, pricesPaise: { REKHA_HALF: 0 }, refundPolicy: { version: 1 } }),
  }), { code: 'REKHA_PRICE_UNAVAILABLE' });
});

test('readiness reports actual missing indexes and rejects standalone MongoDB transaction topology', async () => {
  const missing = await getMissingPaymentIndexes({ collection: () => ({ indexes: async () => [{ key: { _id: 1 }, unique: true }] }) });
  assert.equal(missing.length, REQUIRED_PAYMENT_INDEXES.length);
  const standalone = { db: { admin: () => ({ command: async () => ({ logicalSessionTimeoutMinutes: 30, isWritablePrimary: true }) }) } };
  await assert.rejects(assertMongoTransactionCapability({ connection: standalone }), { code: 'PAYMENT_TRANSACTIONS_UNAVAILABLE' });
});
