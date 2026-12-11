import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createServer } from 'node:http';
import {
  HELPER_VERIFICATION_MAX_FILE_SIZE,
  helperUploadCapacity,
  parseHelperVerificationUpload,
} from '../middleware/privateUpload.middleware.js';
import { hasValidHelperDocumentSignature } from '../validations/helperDocument.validation.js';

const startServer = async (app) => {
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))),
  };
};

const formWithFile = (name, bytes, type = 'application/pdf') => {
  const form = new FormData();
  form.append(name, new Blob([bytes], { type }), 'verification-document');
  return form;
};

const createUploadApp = ({ delayMs = 0 } = {}) => {
  const app = express();
  app.post('/', helperUploadCapacity, parseHelperVerificationUpload, async (req, res) => {
    const files = Object.values(req.files || {}).flat();
    if (files.some((file) => !hasValidHelperDocumentSignature(file))) {
      return res.status(400).json({ message: 'Invalid document signature.' });
    }
    if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
    return res.status(201).json({ fileCount: files.length });
  });
  return app;
};

test('Helper KYC file signatures accept supported formats and reject malformed or mismatched content', () => {
  assert.equal(hasValidHelperDocumentSignature({ mimetype: 'application/pdf', buffer: Buffer.from('%PDF-1.7') }), true);
  assert.equal(hasValidHelperDocumentSignature({ mimetype: 'image/jpeg', buffer: Buffer.from([0xff, 0xd8, 0xff, 0xdb]) }), true);
  assert.equal(hasValidHelperDocumentSignature({ mimetype: 'image/png', buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]) }), true);
  assert.equal(hasValidHelperDocumentSignature({ mimetype: 'application/pdf', buffer: Buffer.from('not a PDF') }), false);
  assert.equal(hasValidHelperDocumentSignature({ mimetype: 'image/png', buffer: Buffer.alloc(0) }), false);
  assert.equal(hasValidHelperDocumentSignature({ mimetype: 'application/zip', buffer: Buffer.from('%PDF-') }), false);
});

test('Helper upload HTTP middleware rejects unsupported MIME types and oversized files', async (t) => {
  process.env.REKHA_UPLOAD_MAX_CONCURRENT = '3';
  const server = await startServer(createUploadApp());
  t.after(() => server.close());

  const unsupported = await fetch(`${server.url}/`, {
    method: 'POST',
    body: formWithFile('kycDocument', Buffer.from('%PDF-1.7'), 'application/zip'),
  });
  assert.equal(unsupported.status, 400);

  const oversized = await fetch(`${server.url}/`, {
    method: 'POST',
    body: formWithFile('kycDocument', Buffer.alloc(HELPER_VERIFICATION_MAX_FILE_SIZE + 1), 'application/pdf'),
  });
  assert.equal(oversized.status, 413);
});

test('Helper upload concurrency cap rejects excess in-flight requests and releases capacity', async (t) => {
  process.env.REKHA_UPLOAD_MAX_CONCURRENT = '1';
  const server = await startServer(createUploadApp({ delayMs: 80 }));
  t.after(() => {
    delete process.env.REKHA_UPLOAD_MAX_CONCURRENT;
    return server.close();
  });

  const firstRequest = fetch(`${server.url}/`, {
    method: 'POST',
    body: formWithFile('kycDocument', Buffer.from('%PDF-1.7')),
  });
  await new Promise((resolve) => setTimeout(resolve, 20));
  const second = await fetch(`${server.url}/`, {
    method: 'POST',
    body: formWithFile('kycDocument', Buffer.from('%PDF-1.7')),
  });
  assert.equal(second.status, 503);
  assert.equal((await firstRequest).status, 201);

  const afterRelease = await fetch(`${server.url}/`, {
    method: 'POST',
    body: formWithFile('kycDocument', Buffer.from('%PDF-1.7')),
  });
  assert.equal(afterRelease.status, 201);
});

test('Helper upload middleware accepts full 12-field Helper registration multipart payload with both documents', async (t) => {
  process.env.REKHA_UPLOAD_MAX_CONCURRENT = '3';
  const server = await startServer(createUploadApp());
  t.after(() => server.close());

  const form = new FormData();
  const fields = {
    firstName: 'Riya',
    lastName: 'Shah',
    email: 'riya@example.com',
    password: 'strong-pass-123',
    phone: '9876543210',
    gender: 'Female',
    locality: 'Lajpat Nagar',
    city: 'Delhi',
    privateAddress: 'House 12, Block B',
    languages: 'Hindi, English',
    skills: 'Elderly care, Wheelchair help',
    requestedServices: 'hospital_visit,report_pickup',
  };
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  form.append('kycDocument', new Blob([Buffer.from('%PDF-1.7')], { type: 'application/pdf' }), 'kyc.pdf');
  form.append('policeVerificationDocument', new Blob([Buffer.from('%PDF-1.7')], { type: 'application/pdf' }), 'police.pdf');

  const response = await fetch(`${server.url}/`, { method: 'POST', body: form });
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { fileCount: 2 });
});
