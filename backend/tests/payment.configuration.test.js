import test from 'node:test';
import assert from 'node:assert/strict';
import { createOrder, verifyPayment } from '../controllers/payment.controller.js';
import { createRazorpayClient, hasRazorpayCredentials } from '../services/payment.service.js';

test('Razorpay service can initialize without credentials and does not construct a client', () => {
  assert.equal(hasRazorpayCredentials({}), false);
  assert.equal(createRazorpayClient({}), null);
  assert.equal(hasRazorpayCredentials({ RAZORPAY_KEY_ID: ' ', RAZORPAY_KEY_SECRET: 'secret' }), false);
  assert.equal(hasRazorpayCredentials({ RAZORPAY_KEY_ID: 'rzp_test_placeholder', RAZORPAY_KEY_SECRET: 'secret' }), false);
  assert.equal(hasRazorpayCredentials({ RAZORPAY_KEY_ID: 'rzp_test_example', RAZORPAY_KEY_SECRET: 'secret', RAZORPAY_MOCK: 'true' }), false);
});
test('configured client construction preserves Razorpay SDK setup without making a provider call', () => {
  const received = [];
  class RazorpayConstructor { constructor(options) { received.push(options); this.orders = { create: async () => { throw new Error('must not be called'); } }; } }
  const client = createRazorpayClient({ RAZORPAY_KEY_ID: 'rzp_test_unit_fixture', RAZORPAY_KEY_SECRET: 'unit-test-only-secret' }, RazorpayConstructor);
  assert.ok(client instanceof RazorpayConstructor);
  assert.deepEqual(received, [{ key_id: 'rzp_test_unit_fixture', key_secret: 'unit-test-only-secret' }]);
  assert.equal(typeof client.orders.create, 'function');
});

test('appointment payment endpoints return 503 before database or provider work when credentials are absent', async () => {
  assert.equal(hasRazorpayCredentials(process.env), false, 'this regression must run without configured Razorpay credentials');
  for (const handler of [createOrder, verifyPayment]) {
    let responseStatus;
    let responseBody;
    const response = {
      status(value) { responseStatus = value; return this; },
      json(value) { responseBody = value; return this; },
    };
    await handler({ body: {} }, response);
    assert.equal(responseStatus, 503);
    assert.equal(responseBody.code, 'PAYMENT_PROVIDER_NOT_CONFIGURED');
    assert.doesNotMatch(JSON.stringify(responseBody), /mock_order|mock_payment|success/i);
  }
});
