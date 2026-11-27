import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createServer } from 'node:http';

process.env.ABDM_ENV = 'mock';
process.env.JWT_SECRET ||= 'test-secret';

const { encryptText, decryptText } = await import('../utils/abdmCrypto.js');
const svc = await import('../services/abdmCallback.service.js');
const { default: AbdmCallbackLog } = await import('../models/AbdmCallbackLog.js');
const { default: abdmCallbackRoutes } = await import('../routes/abdmCallback.routes.js');

test('callback bodies round-trip through AES-GCM and are not readable in storage', () => {
  const key = Buffer.alloc(32, 7);
  const stored = encryptText('{"linkToken":"secret"}', key);
  assert.match(stored, /^v1:/);
  assert.ok(!stored.includes('secret'));
  assert.equal(decryptText(stored, key), '{"linkToken":"secret"}');
  assert.throws(() => decryptText(stored, Buffer.alloc(32, 8)));
});

test('only allow-listed headers are kept; Authorization is dropped', () => {
  const out = svc.sanitizeHeaders({ authorization: 'Bearer x', cookie: 'a=b', 'request-id': 'r1', 'x-cm-id': 'sbx' });
  assert.deepEqual(out, { 'request-id': 'r1', 'x-cm-id': 'sbx' });
});

test('request ID comes from the header, then from the body', () => {
  assert.equal(svc.extractRequestId({ 'request-id': 'h1' }, { requestId: 'b1' }), 'h1');
  assert.equal(svc.extractRequestId({}, { resp: { requestId: 'b2' } }), 'b2');
  assert.equal(svc.extractRequestId({}, null), undefined);
});

test('callback paths are normalised', () => {
  assert.equal(svc.normalizeCallbackPath('/abdm/v3/hip/token/on-generate-token?x=1'), '/v3/hip/token/on-generate-token');
  assert.equal(svc.normalizeCallbackPath('/abdm/'), '/');
});

test('POST /abdm/* answers 202 and stores the raw body encrypted before any job runs', async (t) => {
  const saved = [];
  const origCreate = AbdmCallbackLog.create;
  const origUpdate = AbdmCallbackLog.updateOne;
  AbdmCallbackLog.create = async (doc) => { const d = { _id: 'log1', ...doc }; saved.push(d); return d; };
  AbdmCallbackLog.updateOne = () => ({ catch: () => {} });
  t.after(() => { AbdmCallbackLog.create = origCreate; AbdmCallbackLog.updateOne = origUpdate; });

  const app = express();
  app.use('/abdm', abdmCallbackRoutes);
  const server = createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => server.close(r)));
  const url = `http://127.0.0.1:${server.address().port}`;

  const body = JSON.stringify({ linkToken: 'tok', resp: { requestId: 'req-9' } });
  const res = await fetch(`${url}/abdm/v3/hip/token/on-generate-token`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer abc' },
    body,
  });
  assert.equal(res.status, 202);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].path, '/v3/hip/token/on-generate-token');
  assert.equal(saved[0].requestId, 'req-9');
  assert.equal(saved[0].authPresent, true);
  assert.equal(saved[0].headers.authorization, undefined);
  assert.ok(!saved[0].body.includes('tok'));
  assert.equal(decryptText(saved[0].body), body);

  const health = await fetch(`${url}/abdm/health`);
  assert.equal(health.status, 200);
});

test('a malformed body is still logged and acknowledged', async (t) => {
  const saved = [];
  const origCreate = AbdmCallbackLog.create;
  AbdmCallbackLog.create = async (doc) => { saved.push(doc); return { _id: 'log2', ...doc }; };
  const origUpdate = AbdmCallbackLog.updateOne;
  AbdmCallbackLog.updateOne = () => ({ catch: () => {} });
  t.after(() => { AbdmCallbackLog.create = origCreate; AbdmCallbackLog.updateOne = origUpdate; });
  const app = express();
  app.use('/abdm', abdmCallbackRoutes);
  const server = createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => server.close(r)));
  const res = await fetch(`http://127.0.0.1:${server.address().port}/abdm/x`, { method: 'POST', body: '{not json' });
  assert.equal(res.status, 202);
  assert.equal(decryptText(saved[0].body), '{not json');
});
