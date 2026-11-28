import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import multer from 'multer';
import { Writable } from 'node:stream';
import { createServer } from 'node:http';
import {
  CLOUDINARY_UPLOAD_LIMITS,
  createCloudinaryUploadFileFilter,
  createCloudinaryUploadStorage,
  handleCloudinaryUploadError,
} from '../middleware/cloudinaryUploadStorage.js';

const startServer = async (app) => {
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))),
  };
};

const createCloudinaryMock = ({ failUpload = false, failUploadAt = 0 } = {}) => {
  const calls = { options: [], bytes: [], destroyed: [] };
  const cloudinary = {
    uploader: {
      upload_stream(options, callback) {
        const chunks = [];
        calls.options.push(options);
        return new Writable({
          write(chunk, _encoding, done) {
            chunks.push(Buffer.from(chunk));
            done();
          },
          final(done) {
            const bytes = Buffer.concat(chunks);
            calls.bytes.push(bytes);
            const shouldFail = failUpload || failUploadAt === calls.options.length;
            setImmediate(() => callback(
              shouldFail ? new Error('provider detail must not be returned') : null,
              shouldFail ? undefined : {
                secure_url: `https://res.cloudinary.com/test/raw/upload/${options.public_id}.pdf`,
                bytes: bytes.length,
                public_id: options.public_id,
              },
            ));
            done();
          },
        });
      },
      destroy(publicId, options, callback) {
        calls.destroyed.push({ publicId, options });
        callback?.(null, { result: 'ok' });
      },
    },
  };
  return { cloudinary, calls };
};

const createUploadServer = ({ cloudinary, fileSize = CLOUDINARY_UPLOAD_LIMITS.fileSize } = {}) => {
  const app = express();
  const uploader = multer({
    storage: createCloudinaryUploadStorage({ cloudinary, folder: 'reports-test' }),
    limits: { ...CLOUDINARY_UPLOAD_LIMITS, fileSize },
    fileFilter: createCloudinaryUploadFileFilter(),
  });
  app.post('/', uploader.single('file'), (req, res) => res.json({
    originalname: req.file.originalname,
    path: req.file.path,
    url: req.file.url,
    size: req.file.size,
    filename: req.file.filename,
  }));
  app.use(handleCloudinaryUploadError);
  return startServer(app);
};

const formWithFile = (bytes, mimeType = 'application/pdf', filename = 'record.pdf') => {
  const form = new FormData();
  form.append('file', new Blob([bytes], { type: mimeType }), filename);
  return form;
};

test('Multer upload stream uses an opaque public ID and preserves compatible result fields', async (t) => {
  const { cloudinary, calls } = createCloudinaryMock();
  const server = await createUploadServer({ cloudinary });
  t.after(() => server.close());

  const response = await fetch(server.url, {
    method: 'POST',
    body: formWithFile(Buffer.from('%PDF-1.7 body'), 'application/pdf', 'patient-report.pdf'),
  });
  assert.equal(response.status, 200);
  const file = await response.json();
  assert.match(file.filename, /^[0-9a-f-]{36}$/i);
  assert.notEqual(file.filename, 'patient-report.pdf');
  assert.equal(file.path, file.url);
  assert.match(file.path, /^https:\/\/res\.cloudinary\.com\//);
  assert.equal(file.size, Buffer.byteLength('%PDF-1.7 body'));
  assert.equal(file.originalname, 'patient-report.pdf');
  assert.deepEqual(calls.options[0], {
    folder: 'reports-test',
    public_id: file.filename,
    overwrite: false,
    unique_filename: false,
    use_filename: false,
    resource_type: 'raw',
    allowed_formats: ['pdf'],
    format: 'pdf',
  });
  assert.equal(calls.bytes.length, 1);
});

test('ampersand filenames are rejected before Cloudinary receives any parameters', async (t) => {
  const { cloudinary, calls } = createCloudinaryMock();
  const server = await createUploadServer({ cloudinary });
  t.after(() => server.close());

  const response = await fetch(server.url, {
    method: 'POST',
    body: formWithFile(Buffer.from('%PDF-1.7'), 'application/pdf', 'report&overwrite=true.pdf'),
  });
  assert.equal(response.status, 400);
  assert.equal(calls.options.length, 0);
});

test('spoofed MIME types, bad signatures and unsupported extensions are rejected before upload', async (t) => {
  const { cloudinary, calls } = createCloudinaryMock();
  const server = await createUploadServer({ cloudinary });
  t.after(() => server.close());

  const spoofedMime = await fetch(server.url, {
    method: 'POST',
    body: formWithFile(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), 'application/pdf', 'image.pdf'),
  });
  assert.equal(spoofedMime.status, 400);

  const badSignature = await fetch(server.url, {
    method: 'POST',
    body: formWithFile(Buffer.from('not a PDF'), 'application/pdf', 'record.pdf'),
  });
  assert.equal(badSignature.status, 400);

  const unsupportedExtension = await fetch(server.url, {
    method: 'POST',
    body: formWithFile(Buffer.from('%PDF-1.7'), 'application/pdf', 'payload.exe'),
  });
  assert.equal(unsupportedExtension.status, 400);
  assert.equal(calls.options.length, 0);
});

test('Multer enforces file size limits and provider failures are cleaned up safely', async (t) => {
  const routeLimitMock = createCloudinaryMock();
  const routeLimitServer = await createUploadServer({ cloudinary: routeLimitMock.cloudinary });
  t.after(() => routeLimitServer.close());
  const routeLimitExceeded = await fetch(routeLimitServer.url, {
    method: 'POST',
    body: formWithFile(Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(CLOUDINARY_UPLOAD_LIMITS.fileSize + 1)])),
  });
  assert.equal(routeLimitExceeded.status, 413, 'the configured 10 MB route limit must be enforced');

  const sizeMock = createCloudinaryMock();
  const sizeServer = await createUploadServer({ cloudinary: sizeMock.cloudinary, fileSize: 8 });
  t.after(() => sizeServer.close());
  const oversized = await fetch(sizeServer.url, {
    method: 'POST',
    body: formWithFile(Buffer.from('%PDF-1.7 exceeds the small test limit'), 'application/pdf'),
  });
  assert.equal(oversized.status, 413);

  const failureMock = createCloudinaryMock({ failUpload: true });
  const failureServer = await createUploadServer({ cloudinary: failureMock.cloudinary });
  t.after(() => failureServer.close());
  const failed = await fetch(failureServer.url, {
    method: 'POST',
    body: formWithFile(Buffer.from('%PDF-1.7 provider failure'), 'application/pdf'),
  });
  assert.equal(failed.status, 502);
  assert.deepEqual(await failed.json(), { message: 'File upload failed. Please try again.' });
  assert.equal(failureMock.calls.destroyed.length, 1);
  assert.match(failureMock.calls.destroyed[0].publicId, /^[0-9a-f-]{36}$/i);
});

test('malformed multipart requests are rejected and a later multi-file failure removes prior assets', async (t) => {
  const malformedMock = createCloudinaryMock();
  const malformedServer = await createUploadServer({ cloudinary: malformedMock.cloudinary });
  t.after(() => malformedServer.close());
  const malformed = await fetch(malformedServer.url, {
    method: 'POST',
    headers: { 'content-type': 'multipart/form-data' },
    body: 'not a multipart body',
  });
  assert.equal(malformed.status, 400);
  assert.deepEqual(await malformed.json(), { message: 'Malformed multipart upload.' });
  assert.equal(malformedMock.calls.options.length, 0);

  const partialMock = createCloudinaryMock({ failUploadAt: 2 });
  const app = express();
  const upload = multer({
    storage: createCloudinaryUploadStorage({ cloudinary: partialMock.cloudinary, folder: 'registration-test' }),
    limits: CLOUDINARY_UPLOAD_LIMITS,
    fileFilter: createCloudinaryUploadFileFilter(),
  });
  app.post('/', upload.fields([{ name: 'first', maxCount: 1 }, { name: 'second', maxCount: 1 }]), (_req, res) => res.sendStatus(201));
  app.use(handleCloudinaryUploadError);
  const partialServer = await startServer(app);
  t.after(() => partialServer.close());
  const form = new FormData();
  form.append('first', new Blob([Buffer.from('%PDF-1.7 first')], { type: 'application/pdf' }), 'first.pdf');
  form.append('second', new Blob([Buffer.from('%PDF-1.7 second')], { type: 'application/pdf' }), 'second.pdf');
  const partialFailure = await fetch(partialServer.url, { method: 'POST', body: form });
  assert.equal(partialFailure.status, 502);
  assert.equal(partialMock.calls.options.length, 2);
  assert.equal(partialMock.calls.destroyed.length, 2, 'failed upload and already-uploaded sibling must both be removed');
});
