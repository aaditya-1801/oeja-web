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
import { SmsAdapter } from '../sms.adapter.js';
import { AuthError, OtpStore } from '../otp.store.js';
import { hashOtp, equalHash, signAccess, verifyAccess, STAFF_ROLES } from '../crypto.js';
import { attachActorFromToken } from '../access.js';
import { randomOejaId } from '../utils/oejaId.generator.js';
import { canonicalPhone } from '../phone.js';
import { SessionService } from '../session.service.js';
import { loginUser } from '../../../../controllers/auth.controller.js';

process.env.JWT_ACCESS_SECRET = 'test-access-secret-that-is-not-a-production-secret';
process.env.JWT_SECRET = 'test-legacy-secret';
process.env.JWT_REFRESH_SECRET = 'test-legacy-refresh-secret';
const user = { _id: '507f1f77bcf86cd799439011', role: 'Patient', isActive: true, status: 'Approved', phone: '+919876543210' };
const validBody = { phone: user.phone, otp: '123456' };
const sessionResult = { user, patient: { user: user._id, oejaId: '0123456789' }, accessToken: signAccess(user),
  refreshToken: 'a'.repeat(64), expiresAt: new Date(Date.now() + 86_400_000) };

async function harness(t, overrides = {}) {
  // Protected route fixtures include the self profile required by hydration.
  t.mock.method(Patient, 'findOne', async () => ({ user: user._id }));
  const calls = [];
  const dependencies = {
    redis: { status: 'ready', ping: async () => 'PONG', eval: async () => 1,
      set: async (...args) => calls.push(['set', ...args]), get: async () => null, del: async () => 1 },
    otpStore: { send: async (...args) => calls.push(['send', ...args]), verify: async (...args) => calls.push(['verify', ...args]) },
    sessions: { patient: async (...args) => { calls.push(['patient', ...args]); return sessionResult; },
      staff: async () => ({ ...sessionResult, user: { ...user, role: 'Admin' } }), refresh: async () => sessionResult },
    dummyPasswordHash: await bcrypt.hash('dummy-password', 4),
    ...overrides,
  };
  const errors = [];
  const app = express();
  app.use(express.json());
  app.use('/api/auth', createAuthRouter(dependencies));
  app.post('/api/auth/login', (req, res) => res.json({ legacy: true }));
  app.use((error, req, res, next) => { errors.push(error); res.status(res.statusCode === 200 ? 500 : res.statusCode).json({ error: 'handled' }); });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  const post = (path, body, headers = {}) => fetch(`http://127.0.0.1:${server.address().port}/api/auth${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body),
  });
  return { post, dependencies, calls, errors };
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

test('phone-only patient validation preserves requirements for all other accounts', async () => {
  await new User({ phone: user.phone, role: 'Patient', authMethod: 'phone' }).validate();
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
  const patient = new User({ phone: '9876543210', role: 'Patient', authMethod: 'phone' });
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
  // Profile hydration now accompanies both legacy and modern account loading.
  t.mock.method(Patient, 'findOne', async () => ({ user: user._id }));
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

test('phone OTP routes do not replace existing email/password login', async t => {
  const { post, dependencies } = await harness(t);
  dependencies.redis.status = 'reconnecting';
  const response = await post('/login', { email: 'patient@example.test', password: 'test' });
  assert.deepEqual(await response.json(), { legacy: true });
});

test('password login issues a managed cookie session and redirects staff to 2FA', async t => {
  let account = { ...user, email: 'patient@example.test', matchPassword: async () => true };
  t.mock.method(User, 'findOne', async () => account);
  t.mock.method(SessionService.prototype, 'password', async (id, device) => { assert.equal(id, user._id); assert.equal(device.ip, '127.0.0.1'); return sessionResult; });
  const req = { get: () => 'test browser', ip: '127.0.0.1', body: { email: 'patient@example.test', password: 'password' } };
  const res = { cookie(name, value, options) { this.cookieOptions = options; this.cookieValue = value; }, statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
  await loginUser(req, res);
  assert.equal(res.statusCode, 200);
  assert.equal(verifyAccess(res.body.token).sub, user._id);
  assert.equal(res.body.refreshToken, undefined);
  assert.equal(res.cookieValue, sessionResult.refreshToken);
  assert.equal(res.cookieOptions.httpOnly, true);
  assert.equal(res.cookieOptions.path, '/api/auth');
  for (const role of STAFF_ROLES) {
    account = { ...account, role };
    await loginUser(req, res);
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.code, 'STAFF_2FA_REQUIRED');
    assert.equal(res.body.token, undefined);
  }
});

test('send is generic, has no account lookup, and validates E.164 before delivery', async t => {
  t.mock.method(User, 'findOne', () => { throw new Error('send must not look up accounts'); });
  const { post, calls } = await harness(t);
  assert.equal((await post('/otp/send', { phone: '9876543210' })).status, 400);
  assert.equal((await post('/otp/send', { phone: { $ne: null } })).status, 400);
  const response = await post('/otp/send', validBody);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { success: true, message: 'If valid, OTP sent successfully' });
  assert.equal(calls.filter(call => call[0] === 'send').length, 1);
});

test('verification issues only a cookie refresh token and a JSON access token', async t => {
  const { post, calls } = await harness(t);
  assert.equal((await post('/otp/verify', { ...validBody, otp: 123456 })).status, 400);
  const response = await post('/otp/verify', validBody);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.accessToken, sessionResult.accessToken);
  assert.equal(body.refreshToken, undefined);
  assert.equal(body.user.password, undefined);
  const cookie = response.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly/); assert.match(cookie, /SameSite=Lax/); assert.match(cookie, /Path=\/api\/auth/);
  assert.deepEqual(calls.map(call => call[0]), ['verify', 'patient']);
});

test('Redis outage blocks new authentication and refresh', async t => {
  const { post, dependencies, calls } = await harness(t);
  dependencies.redis.status = 'reconnecting';
  for (const path of ['/otp/send', '/otp/verify', '/staff/login', '/staff/otp', '/refresh']) {
    assert.equal((await post(path, validBody)).status, 503);
  }
  assert.equal(calls.length, 0);
});

test('unexpected delivery errors reach the Express error handler', async t => {
  const failure = new Error('provider unavailable');
  const { post, errors } = await harness(t, { otpStore: { send: async () => { throw failure; } } });
  assert.equal((await post('/otp/send', validBody)).status, 500);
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

test('devices requires authentication and returns only the authenticated user list', async t => {
  const { post, dependencies } = await harness(t);
  t.mock.method(User, 'findById', () => ({ select: async () => user }));
  dependencies.sessions.devices = async id => {
    assert.equal(String(id), user._id);
    return [{ familyId: 'test-family' }];
  };
  const base = (await post('/login', {})).url;
  const url = new URL('/api/auth/devices?userId=someone-else', base);
  assert.equal((await fetch(url)).status, 401);
  const response = await fetch(url, { headers: { Authorization: `Bearer ${signAccess(user)}` } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual((await response.json()).devices, [{ familyId: 'test-family' }]);
});

test('lockout is returned with millisecond retryAfter and HTTP seconds', async t => {
  const { post } = await harness(t, { otpStore: { send: async () => { throw new AuthError(429, 'OTP_LOCKED', 'OTP_LOCKED', 900000); } } });
  const response = await post('/otp/send', validBody);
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

test('staff login verifies password and sends a challenge only for approved staff', async t => {
  const passwordHash = await bcrypt.hash('correct-password', 4);
  let current = { ...user, role: 'Admin', password: passwordHash };
  t.mock.method(User, 'findOne', async () => current);
  const { post, calls } = await harness(t);
  const credentials = { email: 'staff@example.test', password: 'correct-password' };
  assert.equal((await post('/staff/login', { ...credentials, password: 'wrong' })).status, 401);
  current = { ...current, role: 'Patient' };
  assert.equal((await post('/staff/login', credentials)).status, 401);
  current = { ...current, role: 'Admin' };
  const response = await post('/staff/login', credentials);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.match(body.challengeToken, /^[a-f0-9]{64}$/);
  assert.equal(body.expiresIn, 300);
  assert.equal(body.accessToken, undefined);
  assert.equal(response.headers.get('set-cookie'), null);
  assert.equal(calls.find(call => call[0] === 'send')[3], 'staff');
});

test('staff OTP resolves only its challenge and cannot issue on failed verification', async t => {
  const { post, dependencies, calls } = await harness(t);
  const body = { challengeToken: 'c'.repeat(64), otp: '123456' };
  assert.equal((await post('/staff/otp', body)).status, 400);
  dependencies.redis.get = async () => JSON.stringify({ userId: user._id, phone: user.phone });
  let issued = 0;
  dependencies.sessions.staff = async (id, phone) => {
    issued++; assert.equal(id, user._id); assert.equal(phone, user.phone);
    return { ...sessionResult, user: { ...user, role: 'Admin' } };
  };
  const response = await post('/staff/otp', body);
  assert.equal(response.status, 200);
  assert.equal(issued, 1);
  const verification = calls.find(call => call[0] === 'verify');
  assert.equal(verification[3], 'staff');
  assert.equal(verification[4], crypto.createHash('sha256').update(body.challengeToken).digest('hex'));
  dependencies.otpStore.verify = async () => { throw new AuthError(429, 'OTP_LOCKED'); };
  assert.equal((await post('/staff/otp', body)).status, 429);
  assert.equal(issued, 1);
});

test('production session cookies carry Secure and HTTP-only flags', async t => {
  const previous = process.env.APP_ENV;
  process.env.APP_ENV = 'production';
  t.after(() => { if (previous === undefined) delete process.env.APP_ENV; else process.env.APP_ENV = previous; });
  const { post } = await harness(t);
  const response = await post('/otp/verify', validBody);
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

test('logout-all authenticates the caller and rejects cross-user body parameters', async t => {
  const { post, dependencies } = await harness(t);
  let called = false;
  dependencies.sessions.logoutAll = async id => { called = true; assert.equal(String(id), user._id); };
  t.mock.method(User, 'findById', () => ({ select: async () => user }));
  assert.equal((await post('/logout-all', {})).status, 403);
  assert.equal((await post('/logout-all', {}, { 'X-Requested-With': 'XMLHttpRequest' })).status, 401);
  assert.equal(called, false);
  const response = await post('/logout-all', { userId: 'someone-else' }, {
    'X-Requested-With': 'XMLHttpRequest', Authorization: 'Bearer ' + signAccess(user),
  });
  assert.equal(response.status, 204);
  assert.equal(called, true);
  assert.match(response.headers.get('set-cookie'), /Expires=Thu, 01 Jan 1970/);
});

for (const status of ['reconnecting', 'ready']) {
  test(`session management works with Redis ${status} and unavailable ping`, async t => {
    const { post, dependencies, errors } = await harness(t);
    dependencies.redis.status = status;
    let pings = 0;
    dependencies.redis.ping = async () => { pings++; throw new Error('Redis unavailable'); };
    t.mock.method(User, 'findById', () => ({ select: async () => user }));
    const devices = [{ familyId: 'owned-family', deviceInfo: { ip: '127.0.0.1', userAgent: 'test' } }];
    dependencies.sessions.devices = async id => { assert.equal(String(id), user._id); return devices; };
    let revoked = false;
    dependencies.sessions.logoutAll = async id => { assert.equal(String(id), user._id); revoked = true; };
    const url = new URL('/api/auth/devices', (await post('/login', {})).url);
    const headers = { Authorization: `Bearer ${signAccess(user)}`, 'X-Requested-With': 'XMLHttpRequest' };
    assert.equal((await fetch(url)).status, 401);
    const response = await fetch(url, { headers });
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).devices, devices);
    assert.equal((await post('/logout-all', {}, { Authorization: headers.Authorization })).status, 403);
    assert.equal((await post('/logout-all', {}, { 'X-Requested-With': 'XMLHttpRequest' })).status, 401);
    assert.equal(revoked, false);
    const logoutResponse = await post('/logout-all', { userId: 'another-user' }, headers);
    assert.equal(logoutResponse.status, 204);
    assert.match(logoutResponse.headers.get('set-cookie'), /Expires=Thu, 01 Jan 1970/);
    assert.equal(revoked, true);
    const failure = new Error('MongoDB unavailable');
    dependencies.sessions.devices = dependencies.sessions.logoutAll = async () => { throw failure; };
    assert.equal((await fetch(url, { headers })).status, 500);
    assert.equal((await post('/logout-all', {}, headers)).status, 500);
    assert.deepEqual(errors, [failure, failure]);
    assert.equal(pings, 0);
    for (const path of ['/otp/send', '/otp/verify', '/staff/login', '/staff/otp', '/refresh', '/logout']) {
      assert.equal((await post(path, validBody, headers)).status, 503);
    }
  });
}

test('password login failures never issue a managed session', async t => {
  let issued = 0;
  t.mock.method(SessionService.prototype, 'password', async () => { issued++; return sessionResult; });
  let account = null;
  t.mock.method(User, 'findOne', async () => account);
  const req = { body: { email: 'patient@example.test', password: 'wrong' } };
  const res = { status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
  await loginUser(req, res);
  assert.equal(res.code, 401);
  account = { ...user, matchPassword: async () => false };
  await loginUser(req, res);
  assert.equal(res.code, 401);
  for (const state of [{ isActive: false }, { status: 'Pending' }, { status: 'Rejected' }]) {
    account = { ...user, ...state, matchPassword: async () => true };
    await loginUser(req, res);
    assert.ok([401, 403].includes(res.code));
  }
  req.body.email = { $ne: null };
  await loginUser(req, res);
  assert.equal(res.code, 400);
  assert.equal(issued, 0);
});
