import test from 'node:test';
import assert from 'node:assert/strict';
import ScanCase from '../models/ScanCase.js';
import queueService from '../services/queue.service.js';
import { markUploadComplete, getCaseById } from '../controllers/scan.controller.js';

const caseId = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const response = () => ({ code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } });
const scanCase = (extra = {}) => ({ _id: caseId, patient: 'owner', status: 'uploaded', secondOpinionConsented: false, ...extra });

// Models the atomic claim: only one caller can take the lease while the case is in an eligible state.
function mockCase(t, doc) {
  let leased = false;
  t.mock.method(ScanCase, 'findById', () => doc);
  t.mock.method(ScanCase, 'findOneAndUpdate', async (_filter, update) => {
    if (leased) return null;
    leased = true;
    return { ...doc, uploadCompletionLeaseUntil: update.$set.uploadCompletionLeaseUntil };
  });
  t.mock.method(ScanCase, 'updateOne', async () => { leased = false; return {}; });
  return t.mock.method(queueService, 'enqueue', () => {});
}

test('only the owner starts processing when an upload completes', async t => {
  const enqueue = mockCase(t, scanCase());
  const owner = response();
  await markUploadComplete({ user: { _id: 'owner', role: 'Patient' }, params: { id: caseId } }, owner);
  assert.equal(owner.code, 200);
  assert.equal(enqueue.mock.callCount(), 1);

  for (const user of [{ _id: 'stranger', role: 'Patient' }, { _id: 'doc', role: 'Doctor' }, { _id: 'r', role: 'Researcher' }]) {
    const res = response();
    await markUploadComplete({ user, params: { id: caseId } }, res);
    assert.equal(res.code, 403, user.role);
  }
  assert.equal(enqueue.mock.callCount(), 1);
});

test('concurrent completions start processing once and carry a stable job identity', async t => {
  const doc = scanCase();
  let leased = false;
  t.mock.method(ScanCase, 'findById', () => doc);
  t.mock.method(ScanCase, 'findOneAndUpdate', async () => { if (leased) return null; leased = true; return { ...doc }; });
  t.mock.method(ScanCase, 'updateOne', async () => ({}));
  const enqueue = t.mock.method(queueService, 'enqueue', () => {});
  const req = () => ({ user: { _id: 'owner', role: 'Patient' }, params: { id: caseId } });
  const [first, second] = [response(), response()];
  await Promise.all([markUploadComplete(req(), first), markUploadComplete(req(), second)]);
  assert.deepEqual([first.code, second.code].sort(), [200, 409]);
  assert.equal(enqueue.mock.callCount(), 1);
  assert.equal(enqueue.mock.calls[0].arguments[2].dedupeKey, `scan.ingest:${caseId}`);
});

test('the queue returns the running job for a repeated key and frees it when the job ends', async () => {
  const { default: queue } = await import('../services/queue.service.js');
  const first = queue.enqueue('unknown.job', {}, { dedupeKey: 'k1' });
  assert.equal(queue.enqueue('unknown.job', {}, { dedupeKey: 'k1' }), first);
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
  assert.notEqual(queue.enqueue('unknown.job', {}, { dedupeKey: 'k1' }), first);
});

test('an assigned clinician is not enough to finish someone else\'s upload', async t => {
  const enqueue = mockCase(t, scanCase({ assignedRadiologist: 'doc' }));
  const res = response();
  await markUploadComplete({ user: { _id: 'doc', role: 'Doctor' }, params: { id: caseId } }, res);
  assert.equal(res.code, 403);
  assert.equal(enqueue.mock.callCount(), 0);
});

test('a case that has already been processed is not restarted', async t => {
  const enqueue = mockCase(t, scanCase({ status: 'reading' }));
  const res = response();
  await markUploadComplete({ user: { _id: 'owner', role: 'Patient' }, params: { id: caseId } }, res);
  assert.equal(res.code, 409);
  assert.equal(enqueue.mock.callCount(), 0);
});

test('clinicians read a case only when it is assigned to them', async t => {
  const readable = (doc) => ({ populate: async () => doc });
  t.mock.method(ScanCase, 'findById', () => readable(scanCase()));
  const unrelated = response();
  await getCaseById({ user: { _id: 'doc', role: 'Doctor' }, params: { id: caseId } }, unrelated);
  assert.equal(unrelated.code, 403);

  t.mock.restoreAll();
  t.mock.method(ScanCase, 'findById', () => readable(scanCase({ assignedRadiologist: 'doc' })));
  const assigned = response();
  const { default: ScanItem } = await import('../models/ScanItem.js');
  const { default: Consent } = await import('../models/Consent.js');
  const { default: ScanOpsTask } = await import('../models/ScanOpsTask.js');
  const list = () => ({ select: async () => [], sort: async () => [] });
  t.mock.method(ScanItem, 'find', list);
  t.mock.method(Consent, 'find', list);
  t.mock.method(ScanOpsTask, 'find', list);
  await getCaseById({ user: { _id: 'doc', role: 'Doctor' }, params: { id: caseId } }, assigned);
  assert.equal(assigned.code, 200);
});
