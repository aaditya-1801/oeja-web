import test from 'node:test';
import assert from 'node:assert/strict';
import Helper from '../models/Helper.js';
import jwt from 'jsonwebtoken';
import { createRefreshAccessTokenHandler } from '../controllers/authSession.controller.js';

const secret = 'local-refresh-controller-test-secret';
const runHandler = async ({ refreshToken, user = { _id: 'patient-id', role: 'Patient', status: 'Approved', isActive: true }, accessTokenIssuer = () => 'fresh-access-token', configuredSecret = secret } = {}) => {
  let status = 200;
  let body;
  let lookupCount = 0;
  const handler = createRefreshAccessTokenHandler({
    userModel: { findById: async () => { lookupCount += 1; return user; } },
    accessTokenIssuer,
    refreshSecret: () => configuredSecret,
    loggerImpl: { warn() {}, error() {} },
  });
  const res = { status(code) { status = code; return this; }, json(data) { body = data; return this; } };
  await handler({ body: { refreshToken } }, res);
  return { status, body, lookupCount };
};

test('a valid refresh JWT with an active user issues only a new access token', async () => {
  const refreshToken = jwt.sign({ id: 'patient-id', role: 'user' }, secret, { expiresIn: '1h' });
  const result = await runHandler({ refreshToken });
  assert.equal(result.status, 200);
  assert.deepEqual(result.body, { token: 'fresh-access-token' });
  assert.equal(result.lookupCount, 1);
});

test('the stateless refresh token can be reused until expiry; no rotation or replay store exists', async () => {
  const refreshToken = jwt.sign({ id: 'admin-id', role: 'user' }, secret, { expiresIn: '1h' });
  const admin = { _id: 'admin-id', role: 'Admin', status: 'Approved', isActive: true };
  const first = await runHandler({ refreshToken, user: admin });
  const replay = await runHandler({ refreshToken, user: admin });
  assert.equal(first.status, 200);
  assert.equal(replay.status, 200);
  assert.equal(first.body.token, 'fresh-access-token');
  assert.equal(replay.body.token, 'fresh-access-token');
});

test('legacy Helper refresh also requires an approved profile', async (t) => {
  let verificationStatus = 'Pending';
  t.mock.method(Helper, 'findOne', () => ({ select: async () => ({ verificationStatus }) }));
  const refreshToken = jwt.sign({ id: 'helper-id', role: 'user' }, secret, { expiresIn: '1h' });
  const helper = { _id: 'helper-id', role: 'Helper', status: 'Approved', isActive: true };
  assert.equal((await runHandler({ refreshToken, user: helper })).status, 403);
  verificationStatus = 'Rejected';
  assert.equal((await runHandler({ refreshToken, user: helper })).status, 403);
  verificationStatus = 'Approved';
  const result = await runHandler({ refreshToken, user: helper });
  assert.equal(result.status, 200);
  assert.equal(result.lookupCount, 1);
});

test('refresh rejects expired, malformed, access-secret, and guest tokens', async () => {
  const expired = jwt.sign({ id: 'patient-id', role: 'user' }, secret, { expiresIn: -1 });
  const wrongSecret = jwt.sign({ id: 'patient-id', role: 'user' }, 'access-token-secret');
  const guest = jwt.sign({ id: 'guest-id', role: 'guest' }, secret, { expiresIn: '1h' });
  for (const refreshToken of [expired, wrongSecret, guest, 'malformed']) {
    const result = await runHandler({ refreshToken });
    assert.equal(result.status, 401);
    assert.equal(result.lookupCount, 0);
  }
});

test('refresh refuses unavailable, inactive, pending, or rejected accounts', async () => {
  assert.equal((await runHandler({ refreshToken: 'valid', configuredSecret: '' })).status, 503);
  const refreshToken = jwt.sign({ id: 'patient-id', role: 'user' }, secret, { expiresIn: '1h' });
  for (const user of [null, { _id: 'patient-id', isActive: false }, { _id: 'patient-id', status: 'Pending' }, { _id: 'patient-id', status: 'Rejected' }]) {
    assert.equal((await runHandler({ refreshToken, user })).status, user ? 403 : 401);
  }
});
