import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';

const caseId = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const dir = await mkdtemp(join(tmpdir(), 'oeja-scan-mw-'));
process.env.SCAN_UPLOAD_TMP_DIR = dir;
process.env.SCAN_UPLOAD_MAX_FILE_BYTES = '1000';
process.env.SCAN_UPLOAD_MAX_REQUEST_BYTES = '1500';
process.env.SCAN_UPLOAD_MAX_CONCURRENT = '1';
process.env.SCAN_UPLOAD_DAILY_BYTES = '5000';

const { default: ScanCase } = await import('../models/ScanCase.js');
const { default: ScanItem } = await import('../models/ScanItem.js');
const { authorizeCaseUpload, receiveScanFiles, resetScanUploadBudget } = await import('../middleware/scanUpload.middleware.js');

let user = { _id: 'owner', role: 'Patient' };
let found = { _id: caseId, patient: 'owner', status: 'started' };
let reached = [];
let gate = null;
let storedToday = 0;

const app = express();
app.post('/cases/:id/upload', (req, _res, next) => { req.user = user; next(); }, authorizeCaseUpload, receiveScanFiles,
  async (req, res) => {
    reached.push(req.files.map((f) => f.size));
    if (gate) await gate;
    res.json({ ok: true });
  });
const server = app.listen(0);
await once(server, 'listening');
const base = `http://127.0.0.1:${server.address().port}`;

test.after(async () => { server.close(); await rm(dir, { recursive: true, force: true }); });
test.beforeEach((t) => {
  user = { _id: 'owner', role: 'Patient' };
  found = { _id: caseId, patient: 'owner', status: 'started' };
  reached = []; gate = null; storedToday = 0;
  resetScanUploadBudget();
  t.mock.method(ScanCase, 'findById', () => ({ select: async () => found }));
  t.mock.method(ScanCase, 'find', () => ({ select: () => ({ lean: async () => [{ _id: caseId }] }) }));
  t.mock.method(ScanItem, 'aggregate', async () => [{ total: storedToday }]);
});

const form = (...sizes) => {
  const body = new FormData();
  sizes.forEach((size, i) => body.append('files', new Blob([Buffer.alloc(size, 7)]), `f${i}.dcm`));
  return body;
};
const post = (body, id = caseId) => fetch(`${base}/cases/${id}/upload`, { method: 'POST', body });
const tempFiles = () => readdir(dir);

test('the owner uploads and temp files are removed once the request ends', async () => {
  const res = await post(form(300, 400));
  assert.equal(res.status, 200);
  assert.deepEqual(reached, [[300, 400]]);
  await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(await tempFiles(), []);
});

test('a stranger is refused before any bytes are written', async () => {
  user = { _id: 'stranger', role: 'Patient' };
  const res = await post(form(300));
  assert.equal(res.status, 403);
  assert.deepEqual(reached, []);
  assert.deepEqual(await tempFiles(), []);
});

test('doctors and closed cases are refused, and malformed ids fail fast', async () => {
  user = { _id: 'doc', role: 'Doctor' };
  assert.equal((await post(form(10))).status, 403);
  user = { _id: 'owner', role: 'Patient' };
  found = { ...found, status: 'delivered' };
  assert.equal((await post(form(10))).status, 409);
  assert.equal((await post(form(10), 'nope')).status, 400);
  assert.deepEqual(reached, []);
});

test('oversized files and oversized batches are rejected and leave nothing behind', async () => {
  assert.equal((await post(form(1001))).status, 413);
  assert.equal((await post(form(900, 900))).status, 413);
  assert.deepEqual(reached, []);
  await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(await tempFiles(), []);
});

test('an account over its daily quota is turned away before any bytes are read', async () => {
  storedToday = 4800;
  const res = await post(form(300));
  assert.equal(res.status, 429);
  assert.ok(res.headers.get('retry-after'));
  assert.deepEqual(reached, []);
  storedToday = 100;
  assert.equal((await post(form(300))).status, 200);
});

test('a second upload for the same case, or beyond the server budget, is turned away', async () => {
  let release;
  gate = new Promise((resolve) => { release = resolve; });
  const first = post(form(10));
  while (!reached.length) await new Promise((r) => setTimeout(r, 10));
  assert.equal((await post(form(10))).status, 409);
  found = { ...found, _id: 'bbbbbbbbbbbbbbbbbbbbbbbb' };
  const other = await post(form(10), 'bbbbbbbbbbbbbbbbbbbbbbbb');
  assert.equal(other.status, 503);
  release();
  assert.equal((await first).status, 200);
  assert.equal((await post(form(10))).status, 200);
});

test('the controller reads staged temp files, blocks executables and stores clean scans', async (t) => {
  const { writeFile } = await import('node:fs/promises');
  const { uploadCaseFiles } = await import('../controllers/scan.controller.js');
  const { default: storageService } = await import('../services/storage.service.js');
  const { default: ScanItem } = await import('../models/ScanItem.js');
  const { default: ScanAuditEvent } = await import('../models/ScanAuditEvent.js');
  const exe = join(dir, 'exe-file'); const dicom = join(dir, 'dicom-file');
  await writeFile(exe, Buffer.concat([Buffer.from('MZ'), Buffer.alloc(100)]));
  await writeFile(dicom, Buffer.concat([Buffer.alloc(128), Buffer.from('DICM'), Buffer.alloc(64)]));

  const doc = { _id: caseId, caseNo: 'C1', patient: 'owner', status: 'started', save: async () => {} };
  t.mock.method(ScanCase, 'findById', async () => doc);
  t.mock.method(ScanAuditEvent, 'create', async () => ({}));
  t.mock.method(ScanAuditEvent.prototype, 'save', async function save() { return this; });
  const saved = t.mock.method(storageService, 'saveFile', async () => {});
  t.mock.method(ScanItem.prototype, 'save', async function save() { return this; });
  const res = () => ({ code: 200, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } });
  const req = (files) => ({ user: { _id: 'owner', role: 'Patient' }, params: { id: caseId }, body: {}, files, ip: '::1' });

  const blocked = res();
  await uploadCaseFiles(req([{ path: exe, originalname: 'viewer.bin', mimetype: 'application/octet-stream' }]), blocked);
  assert.equal(blocked.code, 400);
  const clinical = () => saved.mock.calls.filter((c) => c.arguments[0] === storageService.buckets.CLINICAL);
  assert.equal(clinical().length, 0);

  const ok = res();
  await uploadCaseFiles(req([{ path: dicom, originalname: 'a.dcm', mimetype: 'application/dicom' }]), ok);
  assert.equal(ok.code, 200, JSON.stringify(ok.body));
  assert.equal(clinical().length, 1);
  assert.equal(clinical()[0].arguments[2].length, 196);
});
