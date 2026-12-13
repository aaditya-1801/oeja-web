import test from 'node:test';
import assert from 'node:assert/strict';
import { runVaultMigration, inferRecordFields } from '../services/vaultMigration.service.js';

const matches = (doc, filter) =>
  Object.entries(filter).every(([key, cond]) => {
    if (key === '$or') return cond.some((c) => matches(doc, c));
    const value = doc[key] ?? null;
    if (cond && typeof cond === 'object') {
      if (cond.$in && !cond.$in.includes(value)) return false;
      if (cond.$nin && cond.$nin.includes(value)) return false;
      return true;
    }
    return value === cond;
  });

// Minimal in-memory stand-in for the few Mongoose calls the migration makes.
const fakeModel = (docs = []) => {
  const query = (rows) => ({ select: () => query(rows), lean: async () => rows.map((r) => ({ ...r })) });
  return {
    docs,
    find: (filter = {}) => query(docs.filter((d) => matches(d, filter))),
    create: async (doc) => docs.push({ ...doc }),
    updateOne: async (filter, update, options = {}) => {
      const found = docs.find((d) => matches(d, filter));
      if (found) {
        if (update.$set) Object.assign(found, update.$set);
        return { modifiedCount: update.$set ? 1 : 0, upsertedCount: 0 };
      }
      if (!options.upsert) return { modifiedCount: 0, upsertedCount: 0 };
      const _id = `grant${docs.length + 1}`;
      docs.push({ _id, ...update.$setOnInsert });
      return { modifiedCount: 0, upsertedCount: 1, upsertedId: _id };
    },
  };
};

const setup = () => {
  const objects = new Map();
  const audits = [];
  const deps = {
    MedicalRecord: fakeModel([
      { _id: 'r1', patient: 'p1', recordType: 'Uploaded Document', fileUrl: 'https://files.example.com/a.pdf' },
      { _id: 'r2', patient: 'p1', doctor: 'd1', recordType: 'Prescription' },
      { _id: 'r3', patient: 'p1', recordType: 'Uploaded Document', fileUrl: 'https://evil.example.net/b.pdf' },
    ]),
    MedicalRecordAccess: fakeModel([
      { _id: 'a1', patient: 'p1', doctor: 'd1', status: 'Approved', respondedAt: '2026-01-01' },
      { _id: 'a2', patient: 'p1', doctor: 'd2', status: 'Approved', respondedAt: '2026-01-01' },
      { _id: 'a3', patient: 'p1', doctor: 'd2', status: 'Rejected', respondedAt: '2026-02-01' },
      { _id: 'a4', patient: 'p1', doctor: 'd3', status: 'Approved' },
      { _id: 'a5', patient: 'p1', doctor: 'gone', status: 'Pending' },
    ]),
    AccessGrant: fakeModel([{ _id: 'g0', patient: 'p1', doctor: 'd3', status: 'revoked' }]),
    Patient: fakeModel([{ _id: 'p1', user: 'u1' }]),
    Doctor: fakeModel([{ _id: 'd1' }, { _id: 'd2' }, { _id: 'd3' }]),
    Notification: fakeModel(),
    storage: {
      backendName: 'local',
      putObject: async (key, body) => objects.set(key, body),
      deleteObject: async (key) => objects.delete(key),
    },
    download: async () => Buffer.from('%PDF-1.4 test'),
    audit: async (entry) => audits.push(entry),
    allowedHosts: ['files.example.com'],
  };
  return { deps, objects, audits };
};

test('dry run writes nothing', async () => {
  const { deps, objects, audits } = setup();
  const before = JSON.stringify([deps.MedicalRecord.docs, deps.AccessGrant.docs]);
  const report = await runVaultMigration(deps);

  assert.equal(JSON.stringify([deps.MedicalRecord.docs, deps.AccessGrant.docs]), before);
  assert.equal(objects.size + audits.length + deps.Notification.docs.length, 0);
  assert.equal(report.changesMade, false);
  assert.equal(report.medicalRecords.dryRunCandidates, 1);
  assert.equal(report.medicalRecords.failed, 1); // disallowed host surfaces in the dry run
});

test('execute copies files and fills the fields doctor access filters on', async () => {
  const { deps, objects } = setup();
  await runVaultMigration({ ...deps, execute: true });
  const [r1, r2, r3] = deps.MedicalRecord.docs;

  assert.equal(r1.type, 'Report');
  assert.equal(r1.source, 'upload');
  assert.equal(r1.mimeType, 'application/pdf');
  assert.ok(objects.has(r1.fileKey));
  assert.ok(r1.fileUrl); // kept for rollback
  assert.equal(r2.type, 'Prescription');
  assert.equal(r2.source, 'care');
  assert.equal(r3.fileKey, undefined);
  assert.equal(objects.size, 1);
  assert.equal(deps.AccessGrant.docs.length, 1); // access needs --include-access
});

test('access migration never creates active access and is safe to re-run', async () => {
  const { deps, objects, audits } = setup();
  const args = { ...deps, execute: true, includeAccess: true };
  await runVaultMigration(args);
  const second = await runVaultMigration(args);

  const created = deps.AccessGrant.docs.filter((g) => g.legacyAccessId);
  assert.deepEqual(
    created.map((g) => [g.doctor, g.status]).sort(),
    [['d1', 'pending'], ['d2', 'denied']], // newest rejection beats the older approval
  );
  assert.equal(created.some((g) => g.expiresAt), false);
  assert.equal(deps.Notification.docs.length, 1);
  assert.equal(audits.length, 2);
  assert.equal(objects.size, 1);
  assert.equal(second.changesMade, false);
});

test('existing type and source are never overwritten', () => {
  assert.deepEqual(inferRecordFields({ type: 'Bill', source: 'rekha' }), {});
});

test('uploaded object is removed when the database update fails', async () => {
  const { deps, objects } = setup();
  const original = deps.MedicalRecord.updateOne;
  deps.MedicalRecord.updateOne = async (filter, update, options) => {
    if (update.$set.fileKey) throw new Error('db down');
    return original(filter, update, options);
  };
  const report = await runVaultMigration({ ...deps, execute: true });

  assert.equal(objects.size, 0);
  assert.equal(report.hasFailures, true);
});
