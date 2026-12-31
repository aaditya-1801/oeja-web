import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import ScanCase from '../../models/ScanCase.js';
import queueService from '../../services/queue.service.js';
import ingestService from '../../services/ingest.service.js';
import { markUploadComplete } from '../../controllers/scan.controller.js';

const uri = process.env.MONGO_REKHA_TEST_URI;
const response = () => ({ code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } });

test('simultaneous upload-complete requests start the pipeline once against a real database', { skip: !uri, timeout: 30_000 }, async (t) => {
  assert.match(new URL(uri).pathname, /^\/oeja_rekha_(?:it|test)$/);
  const dbName = `oeja_scan_it_${new mongoose.Types.ObjectId()}`;
  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 5_000 });
  t.after(async () => {
    assert.equal(mongoose.connection.name, dbName);
    try { await mongoose.connection.dropDatabase(); } finally { await mongoose.disconnect(); }
  });
  await ScanCase.init();

  const owner = new mongoose.Types.ObjectId();
  const stranger = new mongoose.Types.ObjectId();
  const scanCase = await ScanCase.create({ caseNo: `IT-${Date.now()}`, patient: owner, status: 'uploaded' });
  const enqueue = t.mock.method(queueService, 'enqueue', () => 'job');
  const call = (user) => {
    const res = response();
    return markUploadComplete({ user, params: { id: String(scanCase._id) } }, res).then(() => res);
  };

  assert.equal((await call({ _id: stranger, role: 'Patient' })).code, 403);
  assert.equal(enqueue.mock.callCount(), 0);

  const results = await Promise.all(Array.from({ length: 5 }, () => call({ _id: owner, role: 'Patient' })));
  const accepted = results.filter((res) => res.code === 200).length;
  assert.ok(accepted >= 1, 'one request must win the claim');
  assert.equal(enqueue.mock.callCount(), accepted);
  for (const { arguments: args } of enqueue.mock.calls) {
    assert.equal(args[2].dedupeKey, `scan.ingest:${scanCase._id}`);
  }
  assert.equal(results.filter((res) => res.code === 409).length, results.length - accepted);

  const stored = await ScanCase.findById(scanCase._id).lean();
  assert.equal(stored.uploadCompletionLeaseUntil, undefined, 'lease is released after the attempt');
  await ScanCase.updateOne({ _id: scanCase._id }, { status: 'reading' });
  assert.equal((await call({ _id: owner, role: 'Patient' })).code, 409);
});

test('with processing in flight, exactly one of five simultaneous requests wins the claim', { skip: !uri, timeout: 30_000 }, async (t) => {
  const dbName = `oeja_scan_it_${new mongoose.Types.ObjectId()}`;
  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 5_000 });
  t.after(async () => {
    assert.equal(mongoose.connection.name, dbName);
    try { await mongoose.connection.dropDatabase(); } finally { await mongoose.disconnect(); }
  });
  await ScanCase.init();

  const owner = new mongoose.Types.ObjectId();
  const scanCase = await ScanCase.create({
    caseNo: `IT-${Date.now()}`, patient: owner, status: 'uploaded', secondOpinionConsented: true,
  });
  const process = t.mock.method(ingestService, 'processClinicalCase', async () => {
    await new Promise((resolve) => setTimeout(resolve, 300));
    return { status: 'checked' };
  });
  const call = () => {
    const res = response();
    return markUploadComplete({ user: { _id: owner, role: 'Patient' }, params: { id: String(scanCase._id) } }, res).then(() => res);
  };

  const results = await Promise.all(Array.from({ length: 5 }, call));
  assert.deepEqual(results.map((res) => res.code).sort(), [200, 409, 409, 409, 409]);
  assert.equal(process.mock.callCount(), 1);
});
