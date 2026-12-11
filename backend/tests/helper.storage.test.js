import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GetBucketPolicyStatusCommand,
  GetPublicAccessBlockCommand,
  PutObjectCommand,
} from '@aws-sdk/client-s3';
import { createPrivateObjectStorage } from '../services/privateObjectStorage.service.js';
import { createHelperDocumentUploadService } from '../services/helperDocumentUpload.service.js';
import { createPrivateObjectCleanupService } from '../services/privateObjectCleanup.service.js';

const privateBucketResponse = {
  PublicAccessBlockConfiguration: {
    BlockPublicAcls: true,
    IgnorePublicAcls: true,
    BlockPublicPolicy: true,
    RestrictPublicBuckets: true,
  },
};

test('private S3 service enforces bucket checks, encryption and signed URL expiration', async () => {
  const sent = [];
  let signOptions;
  const storage = createPrivateObjectStorage({
    env: { AWS_REGION: 'us-east-1', REKHA_PRIVATE_BUCKET: 'private-test', REKHA_KYC_URL_TTL_SECONDS: '90' },
    clientFactory: () => ({
      send: async (command) => {
        sent.push(command);
        if (command instanceof GetPublicAccessBlockCommand) return privateBucketResponse;
        if (command instanceof GetBucketPolicyStatusCommand) return { PolicyStatus: { IsPublic: false } };
        return {};
      },
    }),
    signUrl: async (_client, command, options) => {
      signOptions = options;
      assert.equal(command.input.Key, 'private-key');
      return 'https://signed.example.test/document';
    },
  });

  await storage.storePrivateDocument({ key: 'private-key', buffer: Buffer.from('%PDF-'), contentType: 'application/pdf' });
  const put = sent.find((command) => command instanceof PutObjectCommand);
  assert.equal(put.input.ServerSideEncryption, 'AES256');
  assert.equal(await storage.createPrivateDocumentReadUrl('private-key'), 'https://signed.example.test/document');
  assert.deepEqual(signOptions, { expiresIn: 90 });
  assert.ok(sent.some((command) => command instanceof GetPublicAccessBlockCommand));
});

test('private S3 service refuses public buckets and reports PUT failures', async () => {
  const publicBucket = createPrivateObjectStorage({
    env: { AWS_REGION: 'us-east-1', REKHA_PRIVATE_BUCKET: 'public-test' },
    clientFactory: () => ({ send: async (command) => (
      command instanceof GetPublicAccessBlockCommand
        ? { PublicAccessBlockConfiguration: { BlockPublicAcls: false } }
        : {}
    ) }),
  });
  await assert.rejects(
    publicBucket.storePrivateDocument({ key: 'x', buffer: Buffer.from('x'), contentType: 'application/pdf' }),
    /must block all public access/,
  );

  const failedPut = createPrivateObjectStorage({
    env: { AWS_REGION: 'us-east-1', REKHA_PRIVATE_BUCKET: 'private-test' },
    clientFactory: () => ({ send: async (command) => {
      if (command instanceof GetPublicAccessBlockCommand) return privateBucketResponse;
      if (command instanceof GetBucketPolicyStatusCommand) return { PolicyStatus: { IsPublic: false } };
      throw new Error('simulated S3 PUT failure');
    } }),
  });
  await assert.rejects(
    failedPut.storePrivateDocument({ key: 'private-key', buffer: Buffer.from('%PDF-'), contentType: 'application/pdf' }),
    /simulated S3 PUT failure/,
  );
});

test('failed Helper registration journals intended keys before PUT and retries failed cleanup', async () => {
  let now = 100_000;
  const records = new Map();
  let nextId = 1;
  const CleanupModel = {
    create: async (data) => {
      const record = { ...data, _id: `journal-${nextId++}`, attempts: 0, createdAt: new Date(now) };
      records.set(record._id, record);
      return record;
    },
    findById: (id) => ({ select: async () => records.get(id) }),
    updateOne: async (filter, update) => {
      const record = records.get(filter._id);
      if (!record || (filter.state && record.state !== filter.state)) return { matchedCount: 0 };
      Object.assign(record, update.$set);
      return { matchedCount: 1 };
    },
    deleteOne: async (filter) => {
      const record = records.get(filter._id);
      if (record && (!filter.state || record.state === filter.state)) records.delete(filter._id);
      return { deletedCount: record ? 1 : 0 };
    },
    find: (filter) => ({
      select: () => ({
        limit: async () => [...records.values()].filter((record) => (
          (filter.$or[0].state === record.state && record.nextAttemptAt <= filter.$or[0].nextAttemptAt.$lte)
          || (filter.$or[1].state === record.state && record.createdAt <= filter.$or[1].createdAt.$lte)
        )).map(({ _id }) => ({ _id })),
      }),
    }),
  };
  let failDeleteOnce = true;
  const deleted = [];
  const cleanup = createPrivateObjectCleanupService({
    CleanupModel,
    HelperModel: { deleteOne: async () => ({ deletedCount: 1 }) },
    UserModel: { deleteOne: async () => ({ deletedCount: 1 }) },
    deleteObject: async (key) => {
      deleted.push(key);
      if (key.endsWith('uncertain-put-key') && failDeleteOnce) {
        failDeleteOnce = false;
        throw new Error('simulated cleanup failure');
      }
    },
    loggerImpl: { warn() {}, error() {} },
    now: () => now,
  });
  const upload = createHelperDocumentUploadService({
    store: async ({ key }) => {
      assert.equal(records.size, 1, 'cleanup intent must be durable before the S3 PUT');
      assert.equal(records.values().next().value.objectKeys.includes(key), true);
      throw new Error('simulated uncertain S3 PUT failure');
    },
    createJournal: cleanup.createCleanupJournal,
    completeJournal: cleanup.completeCleanupJournal,
    queueJournal: cleanup.queueCleanupJournal,
    loggerImpl: { error() {} },
    uuid: () => 'uncertain-put-key',
  });

  await assert.rejects(upload({
    userId: 'user-id',
    helperId: 'helper-id',
    files: [{ documentType: 'Kyc', file: { buffer: Buffer.from('%PDF-'), mimetype: 'application/pdf', originalname: 'id.pdf', size: 5 } }],
  }), /simulated uncertain S3 PUT failure/);
  assert.equal(records.size, 1, 'failed cleanup remains durably queued');
  assert.equal(records.values().next().value.state, 'Pending');

  now = records.values().next().value.nextAttemptAt.getTime() + 1;
  await cleanup.processDuePrivateObjectCleanups();
  assert.equal(records.size, 0, 'successful retry removes the cleanup journal');
  assert.equal(deleted.filter((key) => key.endsWith('uncertain-put-key')).length, 2);
});

test('Helper upload cleanup journals are finalized only after the profile save caller completes', async () => {
  const calls = [];
  const upload = createHelperDocumentUploadService({
    store: async () => calls.push('put'),
    createJournal: async () => ({ _id: 'journal' }),
    completeJournal: async () => calls.push('complete'),
    queueJournal: async () => calls.push('queue'),
    uuid: () => 'key',
  });
  const uploaded = await upload({
    userId: 'u', helperId: 'h',
    files: [{ documentType: 'Kyc', file: { buffer: Buffer.from('%PDF-'), mimetype: 'application/pdf', originalname: 'a.pdf', size: 5 } }],
  });
  assert.deepEqual(calls, ['put']);
  assert.equal(uploaded.cleanupJournalId, 'journal');
  await uploaded.complete();
  assert.deepEqual(calls, ['put', 'complete']);
});

test('local dev Rekha storage supports signed KYC document round-trip and is disabled in production', async (t) => {
  const fs = await import('node:fs/promises');
  const os = await import('node:os');
  const path = await import('node:path');
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'oeja-rekha-local-'));
  t.after(() => fs.rm(tmpDir, { recursive: true, force: true }));

  const devStorage = createPrivateObjectStorage({
    env: {
      NODE_ENV: 'development',
      APP_ENV: 'development',
      REKHA_STORAGE_MODE: 'local',
      REKHA_LOCAL_STORAGE_DIR: tmpDir,
      JWT_SECRET: 'local-test-secret',
    },
  });

  const key = 'rekha-kyc/user-1/kyc-doc';
  await devStorage.storePrivateDocument({ key, buffer: Buffer.from('%PDF-1.7 test'), contentType: 'application/pdf' });
  const signedUrl = await devStorage.createPrivateDocumentReadUrl(key, { baseUrl: 'https://demo.trycloudflare.com' });
  assert.match(signedUrl, /^https:\/\/demo\.trycloudflare\.com\/api\/rekha\/private-documents\//);

  const token = decodeURIComponent(signedUrl.split('/private-documents/')[1]);
  const loaded = await devStorage.readLocalPrivateDocumentByToken(token);
  assert.equal(loaded.contentType, 'application/pdf');
  assert.equal(loaded.buffer.toString('utf8'), '%PDF-1.7 test');

  await devStorage.deletePrivateDocument(key);
  await assert.rejects(devStorage.readLocalPrivateDocumentByToken(token), /not found/i);

  // Production must strictly ignore REKHA_STORAGE_MODE=local and require S3 configuration
  const prodStorage = createPrivateObjectStorage({
    env: {
      NODE_ENV: 'production',
      APP_ENV: 'production',
      REKHA_STORAGE_MODE: 'local',
      REKHA_LOCAL_STORAGE_DIR: tmpDir,
    },
  });
  await assert.rejects(
    prodStorage.storePrivateDocument({ key, buffer: Buffer.from('%PDF-1.7'), contentType: 'application/pdf' }),
    /Private document storage is not configured/,
  );
});
