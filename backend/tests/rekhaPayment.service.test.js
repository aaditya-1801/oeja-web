import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { verifyRazorpayPaymentSignature, verifyRazorpayWebhookSignature } from '../services/rekhaRazorpay.service.js';
import { assertProviderPaymentMatches } from '../services/rekhaPayment.service.js';

test('Razorpay payment signatures use HMAC and reject malformed or altered values', () => {
  const secret = 'unit-test-secret';
  const orderId = 'order_abc';
  const paymentId = 'pay_abc';
  const signature = crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
  assert.equal(verifyRazorpayPaymentSignature({ orderId, paymentId, signature, secret }), true);
  assert.equal(verifyRazorpayPaymentSignature({ orderId, paymentId, signature: `${signature.slice(0, -1)}0`, secret }), false);
  assert.equal(verifyRazorpayPaymentSignature({ orderId, paymentId: ' ', signature, secret }), false);
  assert.equal(verifyRazorpayPaymentSignature({ orderId, paymentId, signature: 'not-hex', secret }), false);
});

test('Razorpay webhook signature is computed over the original raw bytes', () => {
  const secret = 'webhook-test-secret';
  const rawBody = Buffer.from('{ "event":"payment.captured" }');
  const signature = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  assert.equal(verifyRazorpayWebhookSignature({ rawBody, signature, secret }), true);
  assert.equal(verifyRazorpayWebhookSignature({ rawBody: Buffer.from(rawBody.toString().replaceAll(' ', '')), signature, secret }), false);
  assert.equal(verifyRazorpayWebhookSignature({ rawBody: rawBody.toString(), signature, secret }), false);
});

test('authoritative provider payment must match payment, order, amount, currency and captured state', () => {
  const expected = { providerPaymentId: 'pay_1', providerOrderId: 'order_1', amountPaise: 14900, currency: 'INR' };
  assert.equal(assertProviderPaymentMatches({ payment: expected, providerPayment: { id: 'pay_1', order_id: 'order_1', amount: 14900, currency: 'INR', status: 'captured' } }), true);
  for (const change of [{ id: 'pay_other' }, { order_id: 'order_other' }, { amount: 1 }, { currency: 'USD' }, { status: 'created' }]) {
    assert.throws(() => assertProviderPaymentMatches({ payment: expected, providerPayment: { id: 'pay_1', order_id: 'order_1', amount: 14900, currency: 'INR', status: 'captured', ...change } }));
  }
});
