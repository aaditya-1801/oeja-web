import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import multer from 'multer';
import { Writable } from 'node:stream';
import { createServer } from 'node:http';
import { v2 as cloudinary } from 'cloudinary';
import {
  CLOUDINARY_UPLOAD_LIMITS,
  cleanupCloudinaryUploadsOnFailure,
  createCloudinaryUploadFileFilter,
  createCloudinaryUploadStorage,
  handleCloudinaryUploadError,
} from '../middleware/cloudinaryUploadStorage.js';
import {
  parseLegacyCloudinaryUrl,
  registrationDocumentOf,
  reviewUrlFor,
  withReviewLinks,
} from '../utils/registrationDocuments.js';

cloudinary.config({ cloud_name: 'demo', api_key: 'key', api_secret: 'secret' });

test('private uploads persist only an object identifier and never a delivery URL', () => {
  const stored = registrationDocumentOf({
    delivery_type: 'authenticated', filename: 'OejaSwasthSetu_Verification/abc.pdf', resource_type: 'raw',
    format: 'pdf', path: 'https://res.cloudinary.com/demo/raw/authenticated/s--sig--/abc.pdf',
  });
  assert.deepEqual({ ...stored, uploadedAt: undefined }, {
    publicId: 'OejaSwasthSetu_Verification/abc.pdf', resourceType: 'raw', deliveryType: 'authenticated', format: 'pdf', uploadedAt: undefined,
  });
  assert.equal(stored.url, undefined);
  assert.deepEqual(Object.keys(registrationDocumentOf({ path: 'https://x/y.pdf' })).sort(), ['uploadedAt', 'url']);
  assert.equal(registrationDocumentOf({}), null);
});

test('review links are signed, expire in ten minutes and are never stored on the record', () => {
  const now = Date.UTC(2026, 11, 31, 12, 0, 0);
  const doc = { publicId: 'F/abc.pdf', resourceType: 'raw', deliveryType: 'authenticated', format: 'pdf' };
  const link = new URL(reviewUrlFor(doc, { now }));
  assert.equal(link.hostname, 'api.cloudinary.com');
  assert.equal(link.searchParams.get('type'), 'authenticated');
  assert.equal(link.searchParams.get('public_id'), 'F/abc.pdf');
  assert.equal(Number(link.searchParams.get('expires_at')), Math.floor(now / 1000) + 600);
  assert.ok(link.searchParams.get('signature'));

  const image = new URL(reviewUrlFor({ publicId: 'F/id', resourceType: 'image', deliveryType: 'authenticated', format: 'jpeg' }, { now }));
  assert.equal(image.pathname, '/v1_1/demo/image/download');
  assert.equal(image.searchParams.get('format'), 'jpeg');
});

test('admin payloads link private documents, hide identifiers and keep legacy records unchanged', () => {
  const profile = {
    toJSON: () => ({
      _id: 'p1',
      registrationDocuments: {
        medicalLicense: { publicId: 'F/a.pdf', resourceType: 'raw', deliveryType: 'authenticated', format: 'pdf', uploadedAt: 'T' },
        degreeCertificate: { url: 'https://res.cloudinary.com/demo/raw/upload/v1/F/b.pdf', uploadedAt: 'T' },
        drugLicenseNumber: 'DL-1',
      },
    }),
  };
  const view = withReviewLinks(profile);
  const license = view.registrationDocuments.medicalLicense;
  assert.match(license.url, /^https:\/\/api\.cloudinary\.com\//);
  assert.deepEqual(Object.keys(license).sort(), ['uploadedAt', 'url']);
  assert.equal(view.registrationDocuments.degreeCertificate.url, 'https://res.cloudinary.com/demo/raw/upload/v1/F/b.pdf');
  assert.equal(view.registrationDocuments.drugLicenseNumber, 'DL-1');
  assert.equal(withReviewLinks({ _id: 'x' })._id, 'x');
});

test('legacy public URLs are parsed into the objects to migrate', () => {
  assert.deepEqual(parseLegacyCloudinaryUrl('https://res.cloudinary.com/demo/raw/upload/v17/OejaSwasthSetu_Reports/abc.pdf'),
    { resourceType: 'raw', publicId: 'OejaSwasthSetu_Reports/abc.pdf', format: 'pdf' });
  assert.deepEqual(parseLegacyCloudinaryUrl('https://res.cloudinary.com/demo/image/upload/OejaSwasthSetu_Reports/abc.jpg'),
    { resourceType: 'image', publicId: 'OejaSwasthSetu_Reports/abc', format: 'jpg' });
  assert.equal(parseLegacyCloudinaryUrl('https://res.cloudinary.com/demo/image/authenticated/s--x--/F/a.jpg'), null);
  assert.equal(parseLegacyCloudinaryUrl('https://evil.example/demo/raw/upload/v1/a.pdf'), null);
  assert.equal(parseLegacyCloudinaryUrl('not a url'), null);
});

const startServer = async (app) => {
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((r) => server.close(r)) };
};

test('the registration uploader requests authenticated delivery and cleans up with the same delivery type', async (t) => {
  const seen = { options: [], destroyed: [] };
  const fake = {
    uploader: {
      upload_stream(options, callback) {
        seen.options.push(options);
        return new Writable({
          write(_chunk, _enc, done) { done(); },
          final(done) {
            setImmediate(() => callback(null, { secure_url: `https://res.cloudinary.com/demo/raw/authenticated/s--sig--/${options.public_id}`, bytes: 12, public_id: `${options.folder}/${options.public_id}` }));
            done();
          },
        });
      },
      destroy(publicId, options, callback) { seen.destroyed.push({ publicId, options }); callback(null, { result: 'ok' }); },
    },
  };
  const app = express();
  const uploader = multer({
    storage: createCloudinaryUploadStorage({ cloudinary: fake, folder: 'verification', preserveRawExtension: true, deliveryType: 'authenticated' }),
    limits: CLOUDINARY_UPLOAD_LIMITS,
    fileFilter: createCloudinaryUploadFileFilter(),
  });
  app.post('/', uploader.single('file'), cleanupCloudinaryUploadsOnFailure(fake), (req, res) => {
    res.status(req.query.fail ? 400 : 200).json(registrationDocumentOf(req.file));
  });
  app.use(handleCloudinaryUploadError);
  const server = await startServer(app);
  t.after(() => server.close());

  const send = (query = '') => {
    const form = new FormData();
    form.append('file', new Blob([Buffer.from('%PDF-1.7 body')], { type: 'application/pdf' }), 'licence.pdf');
    return fetch(`${server.url}/${query}`, { method: 'POST', body: form });
  };
  const ok = await send();
  const doc = await ok.json();
  assert.equal(seen.options[0].type, 'authenticated');
  assert.match(seen.options[0].public_id, /\.pdf$/);
  assert.equal(doc.deliveryType, 'authenticated');
  assert.equal(doc.publicId, `verification/${seen.options[0].public_id}`);
  assert.equal(doc.url, undefined);

  await send('?fail=1');
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(seen.destroyed.at(-1).options.type, 'authenticated');
});
