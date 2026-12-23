import { sha256 } from '../../src/modules/auth/crypto.js';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import express from 'express';
import mongoose from 'mongoose';
import User from '../../models/User.js';
import Volunteer from '../../models/Volunteer.js';
import VolunteerPushDevice from '../../models/VolunteerPushDevice.js';
import EmergencyRequest from '../../models/EmergencyRequest.js';
import emergencyRoutes from '../../routes/emergency.routes.js';
import { createAuthRouter } from '../../src/modules/auth/auth.routes.js';
import { RefreshToken } from '../../src/modules/auth/models.js';
import { SessionService } from '../../src/modules/auth/session.service.js';
import { processVolunteerPush } from '../../services/volunteerPush.service.js';

const uri = process.env.MONGO_REKHA_TEST_URI;

test('volunteer push alerts are queued, retried, private and linked to an active session', { skip: !uri, timeout: 30_000 }, async (t) => {
  assert.match(new URL(uri).pathname, /^\/oeja_rekha_(?:it|test)$/);
  const dbName = `oeja_volunteer_push_it_${new mongoose.Types.ObjectId()}`;
  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 5_000 });
  t.after(async () => {
    assert.equal(mongoose.connection.name, dbName);
    try { await mongoose.connection.dropDatabase(); } finally { await mongoose.disconnect(); }
  });
  process.env.JWT_ACCESS_SECRET ||= 'isolated-volunteer-push-test-secret';
  await Promise.all([User.init(), Volunteer.init(), VolunteerPushDevice.init(), EmergencyRequest.init(), RefreshToken.init()]);

  const sessions = new SessionService();
  const app = express();
  app.use(express.json());
  app.use('/api/emergencies', emergencyRoutes);
  app.use('/api/auth/phone', createAuthRouter({
    redis: { status: 'ready', ping: async () => 'PONG', eval: async () => 1 },
    sessions,
  }));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const request = async (path, { method = 'POST', body, refreshToken, csrf = true } = {}) => fetch(
    `http://127.0.0.1:${server.address().port}/api${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(csrf ? { 'X-Requested-With': 'XMLHttpRequest' } : {}),
        ...(refreshToken ? { Cookie: `refreshToken=${refreshToken}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
  );

  const createUser = (role, index) => User.create({
    role, status: 'Approved', firstName: 'Test', lastName: 'Volunteer',
    email: `push-${index}@example.test`, phone: `+91900001100${index}`, password: 'TestPassword123!',
  });
  const volunteerUser = await createUser('Volunteer', 1);
  const otherUser = await createUser('Admin', 2);
  const volunteer = await Volunteer.create({
    user: volunteerUser._id,
    isAvailable: true,
    location: { type: 'Point', coordinates: [77.5946, 12.9716] },
    lastLocationUpdatedAt: new Date(),
    notificationPreferences: { inAppEnabled: false, smsEnabled: false, emailEnabled: false },
  });
  const session = await sessions.email(volunteerUser._id, volunteerUser.email, sha256(volunteerUser.password), {});
  const otherSession = await sessions.email(otherUser._id, otherUser.email, sha256(otherUser.password), {});
  const devicePath = '/auth/phone/volunteer/push-device';
  const expoToken = 'ExpoPushToken[volunteer-test-only]';
  const register = (refreshToken, csrf) => request(devicePath, {
    method: 'PUT', refreshToken, csrf, body: { expoToken },
  });
  assert.equal((await register(undefined)).status, 401);
  assert.equal((await register(session.refreshToken, false)).status, 403);
  assert.equal((await register(otherSession.refreshToken)).status, 403);
  assert.equal((await register(session.refreshToken)).status, 204);
  assert.equal((await VolunteerPushDevice.findOne({ expoToken })).userId.toString(), String(volunteerUser._id));

  const createOffer = async () => {
    const response = await request('/emergencies', {
      body: {
        guestName: 'Test Requester', guestPhone: '9000001234',
        location: { longitude: 77.5946, latitude: 12.9716 },
        resolvedAddress: '10 Private Test Street', medicalSummary: 'Private clinical details',
        idempotencyKey: String(new mongoose.Types.ObjectId()),
      },
    });
    assert.equal(response.status, 201);
    return (await response.json()).emergencyId;
  };
  const id = await createOffer();
  let sends = 0;
  const transientFailure = async () => {
    sends += 1;
    return new Response(null, { status: 503 });
  };
  await processVolunteerPush({ fetchImpl: transientFailure });
  const retry = (await EmergencyRequest.findById(id)).dispatchLogs[0].pushNotification;
  assert.equal(retry.attempts, 1);
  assert.ok(retry.nextAttemptAt > new Date());
  assert.equal(sends, 1);

  const successfulPush = async (url, options) => {
    sends += 1;
    assert.ok(url.endsWith('/send'));
    const [message] = JSON.parse(options.body);
    assert.equal(message.to, expoToken);
    assert.equal(message.channelId, 'volunteer-dispatch');
    assert.deepEqual(message.data, { type: 'volunteer-dispatch' });
    assert.doesNotMatch(options.body, /Private Test Street|clinical details|Test Requester/);
    return Response.json({ data: [{ status: 'ok', id: 'test-receipt' }] });
  };
  await Promise.all([
    processVolunteerPush({ fetchImpl: successfulPush, now: retry.nextAttemptAt }),
    processVolunteerPush({ fetchImpl: successfulPush, now: retry.nextAttemptAt }),
  ]);
  assert.equal(sends, 2);
  assert.equal((await EmergencyRequest.findById(id)).dispatchLogs[0].pushNotification.nextAttemptAt, null);
  assert.equal((await register(session.refreshToken)).status, 204);
  const device = await VolunteerPushDevice.findOne({ expoToken });
  assert.equal(device.receiptId, 'test-receipt');
  await processVolunteerPush({
    now: device.receiptCheckAt,
    fetchImpl: async (url) => {
      assert.ok(url.endsWith('/getReceipts'));
      return Response.json({ data: { 'test-receipt': { status: 'error', details: { error: 'DeviceNotRegistered' } } } });
    },
  });
  assert.equal(await VolunteerPushDevice.countDocuments({ expoToken }), 0);

  assert.equal((await register(session.refreshToken)).status, 204);
  const later = await createOffer();
  assert.equal((await request('/auth/phone/logout', { refreshToken: session.refreshToken })).status, 204);
  assert.equal((await register(session.refreshToken)).status, 401);
  await processVolunteerPush({ fetchImpl: async () => { sends += 1; return Response.json({ data: [] }); } });
  assert.equal(sends, 2);
  const dispatched = await EmergencyRequest.findById(later);
  assert.equal(dispatched.dispatchLogs[0].volunteer.toString(), String(volunteer._id));
  assert.equal(dispatched.dispatchLogs[0].pushNotification.nextAttemptAt, null);
});
