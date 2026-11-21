import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { calculatePolicyRefundAmountPaise, refundProviderIdentity } from '../services/rekhaRefund.service.js';

const bookingId = new mongoose.Types.ObjectId();
const paymentId = new mongoose.Types.ObjectId();
const booking = {
  _id: bookingId,
  priceSnapshot: { pricingConfigVersion: 4, refundPolicyVersion: 2 },
};
const config = {
  version: 4,
  refundPolicy: {
    version: 2,
    cancellationAtLeastSixHoursPercent: 100,
    cancellationInsideSixHoursPercent: 50,
    helperNoShowPercent: 100,
    paidUnfulfilledPercent: 100,
  },
};

test('refund policy calculates full and half refunds in integer paise from the immutable policy snapshot', () => {
  const full = calculatePolicyRefundAmountPaise({
    capturedAmountPaise: 14901, booking, pricingConfig: config,
    operation: { payment: paymentId, booking: bookingId, policyVersion: 2, reason: 'cancellation_early', amountPaise: 14901 },
  });
  const half = calculatePolicyRefundAmountPaise({
    capturedAmountPaise: 14901, booking, pricingConfig: config,
    operation: { payment: paymentId, booking: bookingId, policyVersion: 2, reason: 'cancellation_late', amountPaise: 7450 },
  });
  assert.deepEqual(full, { amountPaise: 14901, percentage: 100 });
  assert.deepEqual(half, { amountPaise: 7450, percentage: 50 });
});

test('refund policy rejects client/arbitrary amounts and mismatched booking versions', () => {
  assert.throws(() => calculatePolicyRefundAmountPaise({
    capturedAmountPaise: 14900, booking, pricingConfig: config,
    operation: { payment: paymentId, booking: bookingId, policyVersion: 2, reason: 'cancellation_late', amountPaise: 14900 },
  }), { code: 'REFUND_AMOUNT_POLICY_MISMATCH' });
  assert.throws(() => calculatePolicyRefundAmountPaise({
    capturedAmountPaise: 14900, booking, pricingConfig: { ...config, version: 5 },
    operation: { payment: paymentId, booking: bookingId, policyVersion: 2, reason: 'cancellation_early', amountPaise: 14900 },
  }), { code: 'REFUND_POLICY_SNAPSHOT_MISMATCH' });
});

test('provider refund key is deterministic and valid for Razorpay refund idempotency', () => {
  const operationId = new mongoose.Types.ObjectId().toString();
  const first = refundProviderIdentity(operationId);
  assert.deepEqual(refundProviderIdentity(operationId), first);
  assert.match(first.idempotencyKey, /^[A-Za-z0-9_-]{10,128}$/);
  assert.equal(first.receipt.length <= 40, true);
  assert.throws(() => refundProviderIdentity('not-an-object-id'), { code: 'REFUND_OPERATION_ID_INVALID' });
});
