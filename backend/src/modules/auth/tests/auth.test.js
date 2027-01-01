import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../../../../models/User.js';
import Patient from '../../../../models/Patient.js';
import { createAuthRouter, readRefreshCookie } from '../auth.routes.js';
import { createAuthModule } from '../index.js';
import { dropUniqueContactIndexes } from '../contactIndexes.js';
import { SmsAdapter } from '../sms.adapter.js';
import { AuthError, OtpStore } from '../otp.store.js';
import { createDevResilientRedis } from '../dev.redis.js';
import { RefreshToken } from '../models.js';
import { hashOtp, equalHash, signAccess, verifyAccess, STAFF_ROLES } from '../crypto.js';
import { attachActorFromToken } from '../access.js';
import { randomOejaId } from '../utils/oejaId.generator.js';
import { canonicalPhone } from '../phone.js';
import { verifyGoogleIdentity } from '../google.service.js';
import transporter from '../../../../config/emailConfig.js';
import { sendEmailCode } from '../emailVerification.js';
import authRoutes from '../../../../routes/auth.routes.js';

process.env.JWT_ACCESS_SECRET = 'test-access-secret-that-is-not-a-production-secret';
process.env.JWT_SECRET = 'test-legacy-secret';
process.env.JWT_REFRESH_SECRET = 'test-legacy-refresh-secret';
const user = { _id: '507f1f77bcf86cd799439011', role: 'Patient', isActive: true, status: 'Approved', phone: '+919876543210' };
const validBody = { phone: user.phone, otp: '123456' };
const sessionResult = { user, patient: { user: user._id, oejaId: '0123456789' }, accessToken: signAccess(user),
  refreshToken: 'a'.repeat(64), expiresAt: new Date(Date.now() + 86_400_000) };

test('password-verified OTP requests recover after 30 seconds on a shared IP', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-01-01T00:00:00Z') });
  const redis = createDevResilientRedis();
  const sent = [];
  const otp = new OtpStore(redis, { sendOtp: async phone => sent.push(phone) }, 'test-secret');
  const phoneAt = index => '+91900000' + String(index).padStart(4, '0');

  for (let index = 0; index < 20; index += 1) await otp.send(phoneAt(index), 'shared-ip');
  await assert.rejects(otp.send(phoneAt(20), 'shared-ip'), error =>
    error.code === 'OTP_RATE_LIMITED' && error.retryAfter === 3_600_000);

  for (let index = 30; index < 50; index += 1) await otp.send(phoneAt(index), 'shared-ip', 'staff');
  await assert.rejects(otp.send(phoneAt(30), 'another-ip', 'staff'), error =>
    error.code === 'OTP_COOLDOWN' && error.retryAfter === 30_000);
  await assert.rejects(otp.send(phoneAt(50), 'shared-ip', 'staff'), error =>
    error.code === 'OTP_RATE_LIMITED' && error.retryAfter === 30_000);
  t.mock.timers.tick(29_999);
  await assert.rejects(otp.send(phoneAt(50), 'shared-ip', 'staff'), error => error.retryAfter === 1);
  t.mock.timers.tick(1);
  await otp.send(phoneAt(50), 'shared-ip', 'staff');
  await otp.send(phoneAt(30), 'shared-ip', 'staff');
  assert.equal(sent.length, 42);
});

async function harness(t, overrides = {}) {
  const redis = createDevResilientRedis();
  const dependencies = {
    redis: { ...redis, status: 'ready' },
    emailOtpStore: new OtpStore(redis, { sendOtp: sendEmailCode }, 'email-test-secret'),
    sessions: { email: async () => ({ ...sessionResult, user: { ...user, role: 'Admin' } }), refresh: async () => sessionResult },
    dummyPasswordHash: await bcrypt.hash('dummy-password', 4),
    ...overrides,
  };
  const errors = [];
  const app = express();
  app.use(express.json());
  app.use('/api/auth', createAuthRouter(dependencies));
  app.locals.authRedis = dependencies.redis;
  app.use('/api/auth', authRoutes);
  app.use((error, req, res, next) => { errors.push(error); res.status(res.statusCode === 200 ? 500 : res.statusCode).json({ error: 'handled' }); });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  const post = (path, body, headers = {}) => fetch(`http://127.0.0.1:${server.address().port}/api/auth${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body),
  });
  return { post, dependencies, errors };
}

test('OTP HMAC uses phone binding and rejects missing or malformed hashes', () => {
  const expected = crypto.createHmac('sha256', 'test').update('+919876543210123456').digest('hex');
  assert.equal(hashOtp(user.phone, '123456', 'test'), expected);
  assert.equal(equalHash(expected, expected), true);
  for (const stored of [null, '', 'ff', 'z'.repeat(64)]) assert.equal(equalHash(stored, expected), false);
  assert.equal(equalHash(expected, hashOtp('+919876543211', '123456', 'test')), false);
});

test('OejaIDs have exactly 10 characters in the Crockford alphabet', () => {
  for (let i = 0; i < 1000; i++) assert.match(randomOejaId(), /^[0123456789ABCDEFGHJKMNPQRSTVWXYZ]{10}$/);
});

test('new phone-only accounts are rejected and existing patient records remain readable', async () => {
  const legacy = { phone: user.phone, role: 'Patient', authMethod: 'phone' };
  await assert.rejects(new User(legacy).validate(), /authMethod/);
  await User.hydrate(legacy).validate();
  await assert.rejects(new User({ phone: user.phone, role: 'Patient' }).validate(), /firstName/);
  await assert.rejects(new User({ phone: user.phone, role: 'Admin', authMethod: 'phone' }).validate(), /password/);
  await assert.rejects(new Patient({ user: user._id, oejaId: 'IIIIIIIIII' }).validate(), /oejaId/);
});

test('legacy phone matching requires explicit country configuration and preserves input', async t => {
  assert.equal(canonicalPhone('+919876543210'), '+919876543210');
  assert.throws(() => canonicalPhone('9876543210', ''), /explicitly configured/);
  assert.equal(canonicalPhone('9876543210', '91'), '+919876543210');
  const old = process.env.AUTH_LEGACY_PHONE_COUNTRY_CODE;
  process.env.AUTH_LEGACY_PHONE_COUNTRY_CODE = '91';
  t.after(() => { if (old === undefined) delete process.env.AUTH_LEGACY_PHONE_COUNTRY_CODE; else process.env.AUTH_LEGACY_PHONE_COUNTRY_CODE = old; });
  const patient = new User({ phone: '9876543210', role: 'Patient', firstName: 'Test', lastName: 'Patient', email: 'test@example.test', password: 'test-password' });
  await patient.validate();
  assert.equal(patient.phone, '9876543210');
  assert.equal(patient.authPhone, '+919876543210');
});

test('startup rejects missing secrets and production console SMS', () => {
  for (const key of ['OTP_SECRET', 'JWT_ACCESS_SECRET', 'REDIS_URL']) {
    const env = { OTP_SECRET: 'x', JWT_ACCESS_SECRET: 'y', REDIS_URL: 'redis://localhost', SMS_DRIVER: 'console' };
    delete env[key];
    assert.throws(() => createAuthModule(env), new RegExp(key));
  }
  assert.throws(() => new SmsAdapter({ APP_ENV: 'production', SMS_DRIVER: 'console' }), {
    message: "FATAL: SMS_DRIVER cannot be set to 'console' in production environment!",
  });
  assert.throws(() => new SmsAdapter({ SMS_DRIVER: 'msg91' }), /MSG91_AUTH_KEY/);
});

test('console inbox is available only in-process and returns defensive copies', async t => {
  t.mock.method(console, 'info', () => {});
  const sms = new SmsAdapter({ SMS_DRIVER: 'console', APP_ENV: 'development' });
  await sms.sendOtp(user.phone, '123456');
  const inbox = sms.getDevInbox();
  assert.equal(inbox[0].otp, '123456');
  inbox[0].otp = 'changed';
  assert.equal(sms.getDevInbox()[0].otp, '123456');
});

test('access JWT lifetime, issuer, audience, algorithm and staff MFA are enforced', () => {
  const token = signAccess(user);
  const claims = verifyAccess(token);
  assert.equal(claims.sub, user._id);
  assert.equal(claims.exp - claims.iat, 900);
  assert.throws(() => verifyAccess(jwt.sign({ sub: user._id, role: 'Patient' }, process.env.JWT_ACCESS_SECRET)), /audience|issuer/);
  for (const role of STAFF_ROLES) {
    assert.throws(() => verifyAccess(signAccess({ ...user, role })), /Invalid access claims/);
    assert.equal(verifyAccess(signAccess({ ...user, role }, true)).mfa, true);
  }
});

test('existing patient tokens still work, but legacy staff tokens cannot bypass MFA', async t => {
  let current = user;
  t.mock.method(User, 'findById', () => ({ select: async () => current }));
  const oldToken = jwt.sign({ id: user._id, role: 'user' }, process.env.JWT_SECRET, { expiresIn: '15m' });
  assert.equal((await attachActorFromToken(oldToken)).user.role, 'Patient');
  for (const role of STAFF_ROLES) {
    current = { ...user, role };
    await assert.rejects(attachActorFromToken(oldToken), /Authentication failed/);
    assert.equal((await attachActorFromToken(signAccess(current, true))).user.role, role);
  }
});

test('legacy password and SMS login issue no sessions', async t => {
  const { post } = await harness(t);
  for (const path of ['/login', '/staff/login', '/staff/otp', '/patient/login', '/patient/otp']) {
    const response = await post(path, validBody);
    assert.equal(response.status, 410);
    assert.equal((await response.json()).code, 'EMAIL_LOGIN_REQUIRED');
    assert.equal(response.headers.get('set-cookie'), null);
  }
  assert.equal((await post('/refresh')).status, 403);
});

test('phone alone cannot request a login code or obtain a patient session', async t => {
  const mail = t.mock.method(transporter, 'sendMail', async () => ({ accepted: [] }));
  const { post } = await harness(t);
  for (const path of ['/otp/send', '/otp/verify']) {
    const response = await post(path, validBody);
    assert.equal(response.status, 404);
    assert.equal(response.headers.get('set-cookie'), null);
  }
  assert.equal((await post('/email/login', validBody)).status, 400);
  assert.equal((await post('/email/login/verify', validBody)).status, 400);
  assert.equal(mail.mock.callCount(), 0);
});

async function requestPatientChallenge(t, post) {
  const password = 'test-password';
  const hash = await bcrypt.hash(password, 4);
  t.mock.method(User, 'findOne', async () => ({ ...user, password: hash }));
  return post('/email/login', { email: 'patient@example.test', password });
}

test('Redis outage blocks new authentication and refresh', async t => {
  const mail = t.mock.method(transporter, 'sendMail', async () => ({ accepted: [] }));
  const { post, dependencies } = await harness(t);
  dependencies.redis.status = 'reconnecting';
  for (const path of ['/email/login', '/email/login/verify', '/email/registration', '/email/registration/verify', '/refresh']) {
    assert.equal((await post(path, validBody)).status, 503);
  }
  assert.equal(mail.mock.callCount(), 0);
});

test('unexpected delivery errors reach the Express error handler', async t => {
  const failure = new Error('provider unavailable');
  const { post, errors } = await harness(t, { emailOtpStore: { send: async () => { throw failure; } } });
  assert.equal((await requestPatientChallenge(t, post)).status, 500);
  assert.equal(errors[0], failure);
});

test('refresh requires CSRF header, rejects duplicate cookies and clears replay cookie', async t => {
  const { post, dependencies } = await harness(t);
  const cookie = `refreshToken=${'a'.repeat(64)}`;
  assert.equal(readRefreshCookie(`${cookie}; ${cookie}`), null);
  assert.equal(readRefreshCookie('refreshToken=malformed'), null);
  assert.equal((await post('/refresh', {}, { Cookie: cookie })).status, 403);
  const headers = { Cookie: cookie, 'X-Requested-With': 'XMLHttpRequest' };
  assert.equal((await post('/refresh', {}, headers)).status, 200);
  dependencies.sessions.refresh = async () => { throw new AuthError(401, 'TOKEN_REUSED'); };
  const response = await post('/refresh', {}, headers);
  assert.equal(response.status, 401);
  assert.match(response.headers.get('set-cookie'), /Expires=Thu, 01 Jan 1970/);
});

test('lockout is returned with millisecond retryAfter and HTTP seconds', async t => {
  const { post } = await harness(t, { emailOtpStore: { send: async () => { throw new AuthError(429, 'OTP_LOCKED', 'OTP_LOCKED', 900000); } } });
  const response = await requestPatientChallenge(t, post);
  assert.equal(response.status, 429);
  assert.equal(response.headers.get('retry-after'), '900');
  assert.equal((await response.json()).retryAfter, 900000);
});

test('OTP verification binds the constant-time result to the observed generation', async () => {
  const stored = hashOtp(user.phone, '123456', 'secret');
  const calls = [];
  const store = new OtpStore({ mget: async () => [stored, 'observed-version'],
    eval: async (...args) => { calls.push(args); return ['INVALID', 0]; } }, {}, 'secret');
  await assert.rejects(store.verify(user.phone, '123456'), /OTP expired or invalid/);
  assert.deepEqual(calls[0].slice(-3), [stored, 'observed-version', '1']);
  await assert.rejects(store.verify(user.phone, '000000', 'staff', 'challenge-hash'), /OTP expired or invalid/);
  assert.deepEqual(calls[1].slice(-3), [stored, 'challenge-hash', '0']);
});

test('login emails a six-digit code only after valid credentials and issues one session after verification', async t => {
  const password = 'correct-password';
  const hash = await bcrypt.hash(password, 4);
  const email = 'patient@example.com';
  let account = { ...user, email, password: hash, status: 'Pending' };
  t.mock.method(User, 'findOne', async ({ email: address }) => address === email ? account : null);
  const messages = [];
  t.mock.method(transporter, 'sendMail', async message => {
    messages.push(message);
    return { accepted: [message.to.address] };
  });
  let issued = 0;
  const { post, dependencies } = await harness(t);
  dependencies.sessions.email = async (id, address, passwordVersion) => {
    issued++;
    assert.equal(id, user._id);
    assert.equal(address, email);
    assert.equal(passwordVersion, crypto.createHash('sha256').update(hash).digest('hex'));
    return sessionResult;
  };
  const wrongPassword = await post('/email/login', { email, password: 'wrong' });
  assert.equal(wrongPassword.status, 401);
  assert.equal((await wrongPassword.json()).code, 'AUTH_INVALID');
  const missingEmail = await post('/email/login', { email: 'unknown@example.test', password });
  assert.equal(missingEmail.status, 401);
  assert.equal((await missingEmail.json()).code, 'EMAIL_NOT_REGISTERED');
  assert.equal((await post('/email/login', { email, password })).status, 403);
  assert.equal(messages.length, 0);

  account = { ...account, status: 'Approved' };
  const response = await post('/email/login', { email: email.toUpperCase(), password });
  assert.equal(response.status, 200);
  const { challengeToken, expiresIn, ...other } = await response.json();
  assert.deepEqual(other, {});
  assert.equal(expiresIn, 300);
  assert.equal(response.headers.get('set-cookie'), null);
  assert.equal(messages.length, 1);
  assert.equal(messages[0].to.address, email);
  const otp = messages[0].text.match(/\b\d{6}\b/)[0];
  assert.equal((await post('/email/login/verify', { challengeToken, otp: '000000' })).status, 400);
  assert.equal((await post('/email/registration/verify', { challengeToken, otp })).status, 400);
  assert.equal(issued, 0);

  const verified = await post('/email/login/verify', { challengeToken, otp });
  assert.equal(verified.status, 200);
  const session = await verified.json();
  assert.equal(session.accessToken, sessionResult.accessToken);
  assert.equal(session.refreshToken, undefined);
  assert.match(verified.headers.get('set-cookie'), /HttpOnly/);
  assert.match(verified.headers.get('set-cookie'), /SameSite=Lax/);
  assert.equal((await post('/email/login/verify', { challengeToken, otp })).status, 400);
  assert.equal(issued, 1);
});

test('registration proof is required for every role and stays bound to the verified email and role', async t => {
  const { post, dependencies } = await harness(t);
  const email = 'new-patient@example.com';
  t.mock.method(transporter, 'sendMail', async () => ({ accepted: [] }));
  const failure = await post('/email/registration', { email: 'undeliverable@example.com', kind: 'patient' });
  assert.equal(failure.status, 503);
  assert.equal((await failure.json()).code, 'EMAIL_DELIVERY_FAILED');
  for (const path of ['/register', '/register-doctor', '/register-partner', '/register-helper']) {
    assert.equal((await post(path, {})).status, 403);
  }
  const messages = [];
  transporter.sendMail = async mail => {
    messages.push(mail);
    return { accepted: [mail.to.address] };
  };
  const started = await post('/email/registration', { email, kind: 'patient' });
  assert.equal(started.status, 200);
  const { challengeToken } = await started.json();
  const otp = messages[0].text.match(/\b\d{6}\b/)[0];
  assert.equal((await post('/email/login/verify', { challengeToken, otp })).status, 400);
  const verified = await post('/email/registration/verify', { challengeToken, otp });
  assert.equal(verified.status, 200);
  const { verificationToken } = await verified.json();
  const headers = { 'X-Registration-Verification': verificationToken };
  assert.equal((await post('/register-doctor', { email }, headers)).status, 403);
  const payload = { email, role: 'Patient', firstName: 'Test', lastName: 'Patient', password: 'Password123', phone: '9876543210' };
  assert.equal((await post('/register', { ...payload, email: 'other@example.com' }, headers)).status, 403);
  t.mock.method(User, 'findOne', async () => null);
  t.mock.method(User, 'create', async body => ({ ...user, ...body }));
  t.mock.method(Patient, 'create', async () => ({}));
  const submitted = await post('/register', payload, headers);
  assert.equal(submitted.status, 201);
  assert.equal((await submitted.json()).token, undefined);
  assert.equal((await post('/email/registration/verify', { challengeToken, otp })).status, 400);
  dependencies.redis.status = 'reconnecting';
  assert.equal((await post('/register', payload, headers)).status, 503);
});

test('forgot password sends a branded email and gives known and unknown accounts the same response', async t => {
  const mail = [];
  t.mock.method(transporter, 'sendMail', async message => { mail.push(message); return { accepted: [message.to.address] }; });
  const account = { ...user, email: 'a@example.test', authMethod: 'password', password: 'hashed-password' };
  t.mock.method(User, 'findOne', async ({ email }) => email === account.email ? account : null);
  const { post } = await harness(t);
  const known = await post('/password/forgot', { email: ' A@EXAMPLE.TEST ' });
  const unknown = await post('/password/forgot', { email: 'nobody@example.test' });
  assert.equal(known.status, 200);
  assert.equal(unknown.status, known.status);
  assert.deepEqual(await unknown.json(), await known.json());
  assert.equal(mail.length, 1);
  assert.equal(mail[0].to.address, account.email);
  assert.equal(mail[0].subject, 'Your OejaSwasthSetu password reset code');
  assert.match(mail[0].text, /password reset code is \d{6}\. It expires in 5 minutes/);
});

test('password reset is isolated by email for accounts sharing a phone and revokes only the reset account sessions', async t => {
  const a = { ...user, email: 'a@example.test', authMethod: 'password', password: 'password-hash-a', save: async () => {} };
  const b = { ...a, email: 'b@example.test', _id: '507f1f77bcf86cd799439012', password: 'password-hash-b' };
  const accounts = new Map([[a.email, a], [b.email, b]]);
  const sent = new Map();
  t.mock.method(transporter, 'sendMail', async message => {
    sent.set(message.to.address, message.text.match(/\b\d{6}\b/)[0]);
    return { accepted: [message.to.address] };
  });
  t.mock.method(User, 'findOne', async ({ email }) => accounts.get(email));
  const revoked = [];
  t.mock.method(RefreshToken, 'updateMany', async (...args) => { revoked.push(args); return {}; });
  const { post } = await harness(t);
  assert.equal((await post('/password/forgot', { email: a.email })).status, 200);
  const body = { email: a.email, otp: sent.get(a.email), newPassword: 'NewPassw0rd!' };
  assert.equal((await post('/password/reset', { ...body, newPassword: 'short' })).status, 400);
  assert.equal((await post('/password/reset', { ...body, email: b.email })).status, 400);
  assert.equal(b.password, 'password-hash-b');
  assert.equal((await post('/password/reset', body)).status, 200);
  assert.equal((await post('/password/reset', body)).status, 400);
  assert.equal(a.password, 'NewPassw0rd!');
  assert.deepEqual(revoked.map(([filter]) => filter), [{ userId: a._id }]);
});

test('contact migration removes only unique single-field contact indexes and can run again', async () => {
  const indexes = new Map([
    ['phone_1', { key: { phone: 1 }, unique: true }],
    ['auth_phone_identity', { key: { authPhone: 1 }, unique: true }],
    ['auth_email_unique', { key: { email: 1 }, unique: true }],
    ['compound', { key: { phone: 1, role: 1 }, unique: true }],
    ['user_contact_phone', { key: { phone: 1 } }],
  ]);
  const collection = {
    indexes: async () => [...indexes].map(([name, index]) => ({ name, ...index })),
    dropIndex: async name => { assert.ok(indexes.delete(name)); },
  };
  await dropUniqueContactIndexes(collection);
  await dropUniqueContactIndexes(collection);
  assert.deepEqual([...indexes.keys()], ['auth_email_unique', 'compound', 'user_contact_phone']);
  assert.equal(User.schema.indexes().some(([keys, options]) => (keys.phone || keys.authPhone) && options.unique), false);
});

test('production session cookies carry Secure and HTTP-only flags', async t => {
  const previous = process.env.APP_ENV;
  process.env.APP_ENV = 'production';
  t.after(() => { if (previous === undefined) delete process.env.APP_ENV; else process.env.APP_ENV = previous; });
  const { post } = await harness(t);
  const response = await post('/refresh', {}, {
    'X-Requested-With': 'XMLHttpRequest', Cookie: 'refreshToken=' + sessionResult.refreshToken,
  });
  assert.match(response.headers.get('set-cookie'), /; Secure/);
  assert.match(response.headers.get('set-cookie'), /; HttpOnly/);
});

test('MSG91 uses configured template variables and propagates provider failures', async t => {
  const sms = new SmsAdapter({ SMS_DRIVER: 'msg91', MSG91_AUTH_KEY: 'test-key', MSG91_TEMPLATE_ID: 'test-template', MSG91_OTP_VARIABLE: 'code' });
  let request;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    request = { url, options }; return { ok: true, json: async () => ({ type: 'success' }) };
  });
  await sms.sendOtp(user.phone, '123456');
  assert.equal(request.url, 'https://control.msg91.com/api/v5/flow/');
  assert.deepEqual(JSON.parse(request.options.body).recipients, [{ mobiles: '919876543210', code: '123456' }]);
  globalThis.fetch.mock.mockImplementation(async () => ({ ok: false }));
  await assert.rejects(sms.sendOtp(user.phone, '123456'), /SMS provider rejected/);
});


test('Google verification uses the configured audience and a verified email', async t => {
  const previous = process.env.GOOGLE_OAUTH_CLIENT_ID;
  process.env.GOOGLE_OAUTH_CLIENT_ID = 'fixture.apps.googleusercontent.com';
  t.after(() => {
    if (previous === undefined) delete process.env.GOOGLE_OAUTH_CLIENT_ID;
    else process.env.GOOGLE_OAUTH_CLIENT_ID = previous;
  });
  const tokenInfo = { sub: 'synthetic-google-subject', email: 'patient@gmail.com', email_verified: true, given_name: 'Test' };
  const verify = async ({ idToken, audience }) => {
    assert.equal(idToken, 'synthetic-token');
    assert.equal(audience, process.env.GOOGLE_OAUTH_CLIENT_ID);
    return { getPayload: () => tokenInfo };
  };
  const identity = await verifyGoogleIdentity('synthetic-token', verify);
  assert.equal(identity.sub, tokenInfo.sub);
  assert.equal(identity.email, tokenInfo.email);
  tokenInfo.email_verified = false;
  await assert.rejects(verifyGoogleIdentity('synthetic-token', verify), { code: 'GOOGLE_INVALID' });
});

test('Google verification accepts a comma-separated list of client IDs', async t => {
  const previous = process.env.GOOGLE_OAUTH_CLIENT_ID;
  process.env.GOOGLE_OAUTH_CLIENT_ID = ' web.apps.googleusercontent.com , android-web.apps.googleusercontent.com ,';
  t.after(() => {
    if (previous === undefined) delete process.env.GOOGLE_OAUTH_CLIENT_ID;
    else process.env.GOOGLE_OAUTH_CLIENT_ID = previous;
  });
  let seen;
  const verify = async ({ audience }) => {
    seen = audience;
    return { getPayload: () => ({ sub: 'subject', email: 'patient@gmail.com', email_verified: true }) };
  };
  await verifyGoogleIdentity('synthetic-token', verify);
  assert.deepEqual(seen, ['web.apps.googleusercontent.com', 'android-web.apps.googleusercontent.com']);
  process.env.GOOGLE_OAUTH_CLIENT_ID = '  ';
  await assert.rejects(verifyGoogleIdentity('synthetic-token', verify), { code: 'GOOGLE_UNAVAILABLE' });
});

function captureGoogleCode(t, email) {
  let code;
  t.mock.method(transporter, 'sendMail', async message => {
    assert.equal(message.to.address, email);
    assert.match(message.subject, /sign-in code/);
    code = message.text.match(/\b\d{6}\b/)[0];
    return { accepted: [email] };
  });
  return () => code;
}

test('Google onboarding requires an email code before profile setup and a valid profile before creating a session', async t => {
  const identity = { sub: 'new-patient', email: 'patient@gmail.com', firstName: 'Test', lastName: 'Patient' };
  const getCode = captureGoogleCode(t, identity.email);
  t.mock.method(User, 'findOne', () => ({ select: async () => null }));
  const google = t.mock.fn(async (verified, _device, profile) => {
    assert.equal(verified.sub, identity.sub);
    assert.equal(profile.phone, '+919876543210');
    assert.equal(profile.dateOfBirth.toISOString().slice(0, 10), '1995-05-16');
    return sessionResult;
  });
  const { post } = await harness(t, { verifyGoogle: async () => identity, sessions: { google } });
  const headers = { 'X-Requested-With': 'XMLHttpRequest' };
  assert.equal((await post('/google', { idToken: 'synthetic' })).status, 403);
  const start = await post('/google', { idToken: 'synthetic' }, headers);
  assert.equal(start.status, 200);
  assert.equal(start.headers.get('set-cookie'), null);
  const initial = await start.json();
  assert.equal(initial.onboardingToken, undefined);
  assert.equal(initial.accessToken, undefined);
  const { challengeToken } = initial;
  assert.equal((await post('/google/complete-profile', { onboardingToken: challengeToken }, headers)).status, 401);

  const otp = getCode();
  const wrongCode = otp === '000000' ? '111111' : '000000';
  assert.equal((await post('/google/verify', { challengeToken, otp: wrongCode }, headers)).status, 400);
  assert.equal((await post('/email/login/verify', { challengeToken, otp }, headers)).status, 400);
  const verified = await post('/google/verify', { challengeToken, otp }, headers);
  assert.equal(verified.status, 200);
  assert.equal(verified.headers.get('set-cookie'), null);
  assert.equal(google.mock.callCount(), 0);
  const payload = await verified.json();
  assert.equal(payload.newAccount, true);
  for (const kind of ['doctor', 'partner', 'helper']) {
    const proof = await post('/google/registration-proof', { onboardingToken: payload.onboardingToken, kind }, headers);
    assert.equal(proof.status, 200);
    assert.match((await proof.json()).verificationToken, /^[a-f0-9]{64}$/);
  }
  assert.equal((await post('/google/registration-proof', { onboardingToken: payload.onboardingToken, kind: 'admin' }, headers)).status, 400);
  assert.equal(payload.step, 'profile');
  assert.equal(payload.accessToken, undefined);
  assert.equal((await post('/google/verify', { challengeToken, otp }, headers)).status, 400);

  const profile = { onboardingToken: payload.onboardingToken, firstName: 'Test', lastName: 'Patient', phone: '+919876543210', gender: 'Other' };
  const invalid = await post('/google/complete-profile', { ...profile, dateOfBirth: '1995-02-30' }, headers);
  assert.equal(invalid.status, 400);
  assert.equal(invalid.headers.get('set-cookie'), null);
  assert.equal(google.mock.callCount(), 0);
  const completed = await post('/google/complete-profile', { ...profile, dateOfBirth: '1995-05-16' }, headers);
  assert.equal(completed.status, 200);
  assert.match(completed.headers.get('set-cookie'), /HttpOnly/i);
  assert.equal(google.mock.callCount(), 1);
  assert.equal((await post('/google/complete-profile', { ...profile, dateOfBirth: '1995-05-16' }, headers)).status, 401);
});

for (const role of ['Patient', 'Doctor', 'Helper', 'Partner', 'Admin']) test(role + ' signs in with Google and email verification', async t => {
  const identity = { sub: 'google-subject', email: 'patient@gmail.com' };
  const getCode = captureGoogleCode(t, identity.email);
  const account = { ...user, role, email: identity.email, authMethod: 'password' };
  t.mock.method(User, 'findOne', filter => ({
    select: async () => filter.email || filter.googleSubject === account.googleSubject ? account : null,
  }));
  const google = t.mock.fn(async verified => {
    assert.equal(verified.userId, user._id);
    assert.equal(verified.sub, identity.sub);
    assert.equal(verified.role, role);
    return sessionResult;
  });
  const { post } = await harness(t, { verifyGoogle: async () => identity, sessions: { google } });
  const headers = { 'X-Requested-With': 'XMLHttpRequest' };
  const start = await post('/google', { idToken: 'synthetic' }, headers);
  assert.equal(start.status, 200);
  assert.equal(start.headers.get('set-cookie'), null);
  assert.equal(google.mock.callCount(), 0);
  const { challengeToken } = await start.json();
  const signedIn = await post('/google/verify', { challengeToken, otp: getCode() }, headers);
  assert.equal(signedIn.status, 200);
  assert.match(signedIn.headers.get('set-cookie'), /HttpOnly/i);
  assert.equal((await signedIn.json()).user._id, user._id);
  assert.equal(google.mock.callCount(), 1);

  account.isActive = false;
  assert.equal((await post('/google', { idToken: 'synthetic' }, headers)).status, 403);
  account.isActive = true;
  account.googleSubject = 'other-google-subject';
  assert.equal((await post('/google', { idToken: 'synthetic' }, headers)).status, 403);
  assert.equal(google.mock.callCount(), 1);
});
