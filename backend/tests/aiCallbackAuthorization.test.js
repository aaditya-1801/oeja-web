import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import AiRun from '../models/AiRun.js';
import AiResult from '../models/AiResult.js';
import ScanCase from '../models/ScanCase.js';
import { signAiServiceToken, verifyAiServiceToken } from '../utils/aiServiceToken.js';
import { postRunResult } from '../controllers/aiCallback.controller.js';

const claims = { serviceCode: 'xray-chest', runId: 'run-1', caseNo: 'C1' };
const output = {
  findings: [], modelName: 'm', modelVersion: '1', summary: 's',
};
const response = () => ({ code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } });
const request = (token, runId = 'run-1', body = output) => ({
  params: { runId }, headers: { authorization: `Bearer ${token}` }, body,
});

function mockRun(t, run = {}) {
  const stored = { _id: 'id1', case: 'case1', requestId: 'run-1', serviceCode: 'xray-chest', status: 'dispatched', save: async () => {}, ...run };
  const scanCase = { _id: 'case1', caseNo: 'C1', status: 'ai_running', save: async () => {} };
  t.mock.method(AiRun, 'findOne', async () => stored);
  t.mock.method(ScanCase, 'findById', async () => scanCase);
  const saved = t.mock.method(AiResult.prototype, 'save', async function save() { return this; });
  return { stored, scanCase, saved };
}

test('AI tokens carry their own issuer, audience and purpose and reject user-session tokens', () => {
  const token = signAiServiceToken(claims);
  assert.deepEqual({ ...verifyAiServiceToken(token) }.runId, 'run-1');
  const decoded = jwt.decode(token);
  assert.equal(decoded.purpose, 'ai-run');
  assert.equal(decoded.aud, 'oeja-ai-service');
  // A session-style token signed with the general secret must not pass.
  process.env.JWT_SECRET ||= 'a-general-session-secret-for-testing-only-1234';
  assert.throws(() => verifyAiServiceToken(jwt.sign({ id: 'u1', runId: 'run-1', serviceCode: 'x' }, process.env.JWT_SECRET)));
});

test('a production deployment without a dedicated secret refuses to issue or accept tokens', () => {
  const env = { ...process.env };
  process.env.APP_ENV = 'production'; delete process.env.AI_SERVICE_TOKEN_SECRET;
  assert.throws(() => signAiServiceToken(claims), /AI_SERVICE_TOKEN_SECRET/);
  Object.assign(process.env, env); delete process.env.APP_ENV;
  if (!env.APP_ENV) delete process.env.APP_ENV;
});

test('a result for the run named by the token is accepted', async (t) => {
  const { scanCase, saved } = mockRun(t);
  const res = response();
  await postRunResult(request(signAiServiceToken(claims)), res);
  assert.equal(res.code, 200, JSON.stringify(res.body));
  assert.equal(scanCase.status, 'in_review');
  assert.equal(saved.mock.callCount(), 1);
});

test('a token for another run cannot post to this run', async (t) => {
  const { scanCase, saved } = mockRun(t);
  const res = response();
  await postRunResult(request(signAiServiceToken({ ...claims, runId: 'run-2' })), res);
  assert.equal(res.code, 403);
  assert.equal(scanCase.status, 'ai_running');
  assert.equal(saved.mock.callCount(), 0);
});

test('claims that disagree with the stored run or case are refused without changing state', async (t) => {
  for (const wrong of [{ serviceCode: 'mri-brain' }, { caseNo: 'OTHER' }]) {
    const { scanCase, saved } = mockRun(t);
    const res = response();
    await postRunResult(request(signAiServiceToken({ ...claims, ...wrong })), res);
    assert.equal(res.code, 403, JSON.stringify(wrong));
    assert.equal(scanCase.status, 'ai_running');
    assert.equal(saved.mock.callCount(), 0);
    t.mock.restoreAll();
  }
});

test('a run that already finished does not accept a second result', async (t) => {
  const { saved } = mockRun(t, { status: 'completed' });
  const res = response();
  await postRunResult(request(signAiServiceToken(claims)), res);
  assert.equal(res.code, 409);
  assert.equal(saved.mock.callCount(), 0);
});

test('missing or invalid tokens are rejected', async () => {
  const none = response();
  await postRunResult({ params: { runId: 'run-1' }, headers: {}, body: output }, none);
  assert.equal(none.code, 401);
  const bad = response();
  await postRunResult(request('garbage'), bad);
  assert.equal(bad.code, 401);
});
