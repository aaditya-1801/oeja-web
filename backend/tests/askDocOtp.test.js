import test from 'node:test';
import assert from 'node:assert/strict';
import GuestUser from '../models/GuestUser.js';
import User from '../models/User.js';
import transporter from '../config/emailConfig.js';
import { initAskDoc, resendOtp, verifyOtp } from '../controllers/askdoc.controller.js';
import { createAskDocOtpStore } from '../services/askdocOtp.service.js';
import { createDevResilientRedis } from '../src/modules/auth/dev.redis.js';

const response = () => ({
  statusCode: 200,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
  set() {},
});

test('guest OTP issues a code through the delivery adapter and verifies it only once', async t => {
  const before = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'askdoc-otp-test-fixture';
  t.after(() => {
    if (before === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = before;
  });

  const accountLookup = t.mock.method(User, 'exists', async () => null);
  t.mock.method(GuestUser, 'init', async () => {});
  const update = t.mock.method(GuestUser, 'findOneAndUpdate', async (_filter, fields) => ({
    _id: 'b'.repeat(24), ...fields.$set,
  }));
  const mail = t.mock.method(transporter, 'sendMail', async (message) => ({ accepted: [message.to.address] }));
  const authRedis = createDevResilientRedis(null);
  const askDocOtp = createAskDocOtpStore(authRedis, 'askdoc-otp-test-secret');
  const app = { locals: { askDocOtp, authRedis } };
  const body = { name: 'Example Guest', phone: '9000000002' };
  const missing = response();
  await initAskDoc({ body, app, ip: '127.0.0.1' }, missing);
  assert.equal(missing.statusCode, 400);
  assert.equal(mail.mock.callCount(), 0);

  const issued = response();
  await initAskDoc({ body: { ...body, email: 'Guest@example.test' }, app, ip: '127.0.0.1' }, issued);
  assert.equal(issued.statusCode, 200);
  assert.equal(issued.body.delivery, 'email');
  assert.equal(update.mock.callCount(), 0);
  assert.deepEqual(accountLookup.mock.calls[0].arguments, [{ email: 'guest@example.test' }]);
  const message = mail.mock.calls[0].arguments[0];
  assert.equal(message.to.address, 'guest@example.test');
  assert.match(message.subject, /AskDoc verification code/);
  const code = message.text.match(/\b\d{6}\b/)[0];

  const coolingDown = response();
  await resendOtp({ body: { guestId: issued.body.guestId }, app, ip: '127.0.0.1' }, coolingDown);
  assert.equal(coolingDown.statusCode, 429);
  assert.equal(mail.mock.callCount(), 1);

  const request = { app, body: { guestId: issued.body.guestId, otp: code } };
  const verified = response();
  await verifyOtp(request, verified);
  assert.equal(verified.statusCode, 200);
  assert.deepEqual(verified.body.guest, { _id: 'b'.repeat(24), ...body, phone: '+919000000002', email: 'guest@example.test' });
  assert.ok(verified.body.token);
  assert.deepEqual(update.mock.calls[0].arguments[0], { email: 'guest@example.test' });
  assert.equal(update.mock.calls[0].arguments[1].$set.isVerified, true);

  const replay = response();
  await verifyOtp(request, replay);
  assert.equal(replay.statusCode, 404);
  assert.equal(update.mock.callCount(), 1);
});
