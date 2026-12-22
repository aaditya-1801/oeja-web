import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { createRekhaLocalPrivateStorage, createPrivateDocumentKey } from '../services/rekhaLocalPrivateStorage.service.js';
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

test('localhost Helper verification persists encrypted documents and issues short-lived signed downloads', async () => {
  const docs = new Map();
  const DocumentModel = {
    create: async (doc) => docs.set(doc._id, doc),
    exists: async ({ _id }) => docs.has(_id) ? { _id } : null,
    findById: (id) => ({ select: async () => docs.get(id) }),
    deleteOne: async ({ _id }) => docs.delete(_id),
  };
  const env = { NODE_ENV: 'development', JWT_SECRET: 'local-storage-test-key', PORT: '5001' };
  const localStorage = createRekhaLocalPrivateStorage({ env, DocumentModel });
  const storage = createPrivateObjectStorage({ env, localStorage });
  const key = createPrivateDocumentKey('507f1f77bcf86cd799439011', 'Kyc', 'e5df139e-ebb7-41a9-9b08-c840bde01111', env);
  assert.match(key, /^local-rekha-kyc\//);
  const buffer = Buffer.from('%PDF-test verification document');
  await storage.storePrivateDocument({ key, buffer, contentType: 'application/pdf' });
  assert.equal(docs.size, 1);
  assert.ok(!docs.get(key).ciphertext.equals(buffer));
  const url = new URL(await storage.createPrivateDocumentReadUrl(key));
  assert.equal(url.origin, 'http://localhost:5001');
  const token = decodeURIComponent(url.pathname.split('/').at(-1));
  const { exp, iat } = jwt.decode(token);
  assert.equal(exp - iat, 120);
  const result = await localStorage.read(token);
  assert.deepEqual(result.buffer, buffer);
  assert.equal(result.contentType, 'application/pdf');
  await assert.rejects(localStorage.read(token + 'invalid'));
  docs.get(key).ciphertext[0] ^= 1;
  await assert.rejects(localStorage.read(token));
  await storage.deletePrivateDocument(key);
  assert.equal(docs.size, 0);
  await assert.rejects(localStorage.read(token), /not found/);
  env.NODE_ENV = 'production';
  await assert.rejects(storage.storePrivateDocument({ key, buffer, contentType: 'application/pdf' }), /restricted/);
  assert.match(createPrivateDocumentKey('507f1f77bcf86cd799439011', 'Kyc', 'e5df139e-ebb7-41a9-9b08-c840bde01111', env), /^rekha-kyc\//);
});
