import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { authenticate, loadProfile } from '../../../../middleware/auth.middleware.js';
import User from '../../../../models/User.js';
import Patient from '../../../../models/Patient.js';
import { signAccess } from '../crypto.js';

process.env.JWT_ACCESS_SECRET = 'phase-four-test-secret';
const user = { _id: '507f1f77bcf86cd799439011', role: 'Patient', isActive: true, status: 'Approved' };

// Capture middleware responses without opening sockets or connecting to production.
async function invoke(middleware, req) {
  const result = {};
  const res = {
    status(code) { result.status = code; return this; },
    json(body) { result.body = body; return this; },
  };
  await middleware(req, res, error => { result.next = true; result.error = error; });
  return result;
}

test('authenticate rejects missing, malformed, expired, tampered and invalid-subject tokens', async () => {
  for (const authorization of [undefined, 'Basic xyz', 'BearerXYZ', 'Bearer ']) {
    assert.equal((await invoke(authenticate, { headers: { authorization } })).status, 401);
  }
  const valid = signAccess(user);
  const invalid = [
    valid.slice(0, -8) + 'abcdefgh',
    jwt.sign({ role: 'Patient' }, process.env.JWT_ACCESS_SECRET, { issuer: 'oeja-auth', audience: 'oeja-api', subject: user._id, expiresIn: -1 }),
    jwt.sign({ sub: { $ne: null } }, process.env.JWT_ACCESS_SECRET),
    jwt.sign({ id: user._id }, '', { algorithm: 'none' }),
  ];
  for (const token of invalid) {
    assert.equal((await invoke(authenticate, { headers: { authorization: `Bearer ${token}` } })).status, 401);
  }
  const req = { headers: { authorization: `Bearer ${valid}` } };
  assert.equal((await invoke(authenticate, req)).next, true);
  assert.deepEqual(req.auth, { userId: user._id, role: 'Patient', mfa: false, isModern: true });
});

test('profile hydration excludes passwords and rejects revoked state and missing profiles', async t => {
  let current = user;
  let patient = { user: user._id };
  t.mock.method(User, 'findById', () => ({ select(selection) {
    assert.equal(selection, '-password');
    return Promise.resolve(current);
  } }));
  t.mock.method(Patient, 'findOne', async () => patient);
  const auth = { userId: user._id, role: 'Patient', mfa: false, isModern: true };
  const req = { auth };
  assert.equal((await invoke(loadProfile, req)).next, true);
  assert.equal(req.user.password, undefined);
  assert.equal(req.patient, patient);
  for (const changed of [null, { ...user, isActive: false }, { ...user, role: 'Doctor' }, { ...user, status: 'Pending' }]) {
    current = changed;
    assert.equal((await invoke(loadProfile, { auth })).status, 401);
  }
  current = { ...user, role: 'Doctor' };
  assert.equal((await invoke(loadProfile, { auth: { ...auth, role: 'Doctor' } })).status, 401);
  current = user;
  patient = null;
  assert.equal((await invoke(loadProfile, { auth })).status, 401);
});
