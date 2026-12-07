import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import express from 'express';
import mongoose from 'mongoose';
import LabBooking from '../../models/LabBooking.js';
import Partner from '../../models/Partner.js';
import User from '../../models/User.js';
import { initSocket } from '../../sockets/index.js';
import { signAccess } from '../../src/modules/auth/crypto.js';

const uri = process.env.MONGO_REKHA_TEST_URI;

test('lab bookings progress against persistent storage and private report links stay lab-scoped', { skip: !uri, timeout: 30_000 }, async (t) => {
  assert.match(new URL(uri).pathname, /^\/oeja_rekha_(?:it|test)$/);
  const privateDir = await mkdtemp(join(tmpdir(), 'oeja-lab-reports-'));
  process.env.VAULT_STORAGE_MODE = 'local';
  process.env.VAULT_LOCAL_STORAGE_DIR = privateDir;
  process.env.VAULT_LOCAL_SIGNING_SECRET = 'isolated-lab-storage-test-secret';
  process.env.JWT_ACCESS_SECRET ||= 'isolated-lab-integration-test-secret';
  const dbName = `oeja_lab_it_${new mongoose.Types.ObjectId()}`;
  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 5_000 });
  t.after(async () => {
    assert.equal(mongoose.connection.name, dbName);
    try { await mongoose.connection.dropDatabase(); } finally {
      await mongoose.disconnect();
      await rm(privateDir, { recursive: true, force: true });
    }
  });
  await Promise.all([LabBooking.init(), Partner.init(), User.init()]);

  const { default: partnerRoutes } = await import('../../routes/partner.routes.js');
  const { handleLocalObjectGet } = await import('../../controllers/vault.controller.js');
  const app = express();
  app.use(express.json());
  app.use('/api/partner', partnerRoutes);
  app.get('/api/vault/local-object/:token', handleLocalObjectGet);
  const server = app.listen(0, '127.0.0.1');
  const io = initSocket(server);
  await once(server, 'listening');
  t.after(() => io.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = async (path, token, method = 'GET', body) => {
    const response = await fetch(`${base}/api/partner/lab${path}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: body instanceof FormData ? body : JSON.stringify(body) }),
    });
    return { status: response.status, body: response.status === 204 ? null : await response.json() };
  };
  const createPartner = async (index, partnerType, isVerified = true) => {
    const user = await User.create({
      role: 'Partner', status: 'Approved', firstName: 'Test', lastName: 'Lab',
      email: `lab-${index}@example.test`, phone: `+91900002100${index}`, password: 'TestPassword123!',
    });
    const partner = await Partner.create({
      user: user._id, partnerType, isVerified, clinicName: 'Test Facility', licenseNumber: `LAB-${index}`,
      facilities: ['Test panel'],
    });
    return { token: signAccess(user, true), userId: String(user._id), id: String(partner._id) };
  };
  const first = await createPartner(1, 'Lab');
  const other = await createPartner(2, 'Lab');
  const pharmacy = await createPartner(3, 'Pharmacy');
  const pending = await createPartner(4, 'Lab', false);
  assert.equal((await request('/operations')).status, 401);
  assert.equal((await request('/operations', pharmacy.token)).status, 403);
  assert.equal((await request('/operations', pending.token)).status, 403);
  assert.deepEqual((await request('/operations', first.token)).body, { bookings: [], tests: ['Test panel'] });

  const payload = {
    requestKey: 'test-lab-booking-1', reference: 'Booking 1', testName: 'Test panel',
    collectionMode: 'home', collectionAddress: 'Test collection address', scheduledAt: '2026-12-06T14:00:00.000Z',
  };
  assert.equal((await request('/bookings', first.token, 'POST', { ...payload, testName: 'Unlisted test' })).status, 400);
  const created = await request('/bookings', first.token, 'POST', payload);
  assert.equal(created.status, 201);
  assert.deepEqual(await request('/bookings', first.token, 'POST', payload), { status: 200, body: created.body });
  const id = created.body.id;
  const setStatus = (token, status) => request(`/bookings/${id}/status`, token, 'PATCH', { status });
  const upload = (token, content) => {
    const form = new FormData();
    form.append('file', new Blob([content], { type: 'application/pdf' }), 'report.pdf');
    return request(`/bookings/${id}/report`, token, 'POST', form);
  };

  assert.deepEqual((await request('/operations', other.token)).body.bookings, []);
  assert.equal((await setStatus(other.token, 'accepted')).status, 404);
  assert.equal((await setStatus(first.token, 'progress')).status, 409);
  assert.equal((await setStatus(first.token, 'done')).status, 400);
  const pdf = '%PDF-1.4\nIsolated integration fixture';
  const secondPdf = '%PDF-1.4\nConcurrent integration fixture';
  assert.equal((await upload(first.token, pdf)).status, 409);
  assert.equal((await setStatus(first.token, 'accepted')).status, 204);
  assert.equal((await setStatus(first.token, 'progress')).status, 204);
  assert.equal((await upload(other.token, pdf)).status, 404);
  assert.equal((await upload(first.token, 'not a PDF')).status, 400);
  const uploads = await Promise.all([upload(first.token, pdf), upload(first.token, secondPdf)]);
  assert.deepEqual(uploads.map(({ status }) => status), [204, 204]);
  const files = await readdir(join(privateDir, 'lab-bookings', first.id, id));
  assert.equal(files.filter((name) => name.endsWith('.pdf')).length, 1);

  const [booking] = (await request('/operations', first.token)).body.bookings;
  assert.equal(booking.status, 'done');
  assert.equal(booking.collectionMode, 'home');
  assert.equal(booking.scheduledAt, payload.scheduledAt);
  assert.deepEqual(Object.keys(booking.report), ['uploadedAt']);
  assert.equal((await request(`/bookings/${id}/report`, other.token)).status, 404);
  const link = await request(`/bookings/${id}/report`, first.token);
  assert.equal(link.status, 200);
  assert.equal(link.body.expiresIn, 120);
  assert.match(link.body.path, /^\/api\/vault\/local-object\//);
  const download = await fetch(base + link.body.path);
  assert.equal(download.status, 200);
  assert.match(download.headers.get('content-disposition'), /attachment/);
  assert.ok([pdf, secondPdf].includes(await download.text()));
});
