import test from 'node:test';
import assert from 'node:assert/strict';
import { authorizeRoles } from '../middleware/role.middleware.js';
import Helper from '../models/Helper.js';
import { requireApprovedHelper } from '../middleware/approvedHelper.middleware.js';

const runMiddleware = async (role, allowedRoles) => {
  const response = {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  let nextCalled = false;
  await authorizeRoles(...allowedRoles)(
    { user: role ? { role } : null },
    response,
    () => { nextCalled = true; },
  );
  return { response, nextCalled };
};

test('Helper-only authorization admits Helper and rejects Volunteer, Patient, and anonymous callers', async () => {
  const helper = await runMiddleware('Helper', ['Helper']);
  assert.equal(helper.nextCalled, true);

  for (const role of ['Volunteer', 'Patient', 'Admin']) {
    const result = await runMiddleware(role, ['Helper']);
    assert.equal(result.nextCalled, false);
    assert.equal(result.response.statusCode, 403);
  }

  const anonymous = await runMiddleware(null, ['Helper']);
  assert.equal(anonymous.nextCalled, false);
  assert.equal(anonymous.response.statusCode, 401);
});

test('duty and assignment authorization rejects inactive Helpers and requires approved verification', async (t) => {
  const originalFindOne = Helper.findOne;
  let verificationStatus = 'Approved';
  Helper.findOne = () => ({ select: async () => ({ _id: 'helper-id', verificationStatus }) });
  t.after(() => { Helper.findOne = originalFindOne; });
  const response = { statusCode: 200, body: null, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
  let nextCalled = false;
  await requireApprovedHelper({ user: { _id: 'user-id', isActive: false } }, response, () => { nextCalled = true; });
  assert.equal(response.statusCode, 403);
  assert.equal(nextCalled, false);

  response.statusCode = 200;
  await requireApprovedHelper({ user: { _id: 'user-id', isActive: true } }, response, () => { nextCalled = true; });
  assert.equal(nextCalled, true);

  verificationStatus = 'Pending';
  nextCalled = false;
  response.statusCode = 200;
  await requireApprovedHelper({ user: { _id: 'user-id', isActive: true } }, response, () => { nextCalled = true; });
  assert.equal(response.statusCode, 403);
  assert.equal(nextCalled, false);
});
