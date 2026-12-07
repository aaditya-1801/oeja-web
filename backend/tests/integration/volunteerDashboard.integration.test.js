import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import express from 'express';
import mongoose from 'mongoose';
import User from '../../models/User.js';
import Volunteer from '../../models/Volunteer.js';
import EmergencyRequest from '../../models/EmergencyRequest.js';
import emergencyRoutes from '../../routes/emergency.routes.js';
import volunteerRoutes from '../../routes/volunteer.routes.js';
import { initSocket } from '../../sockets/index.js';
import { signAccess } from '../../src/modules/auth/crypto.js';

const uri = process.env.MONGO_REKHA_TEST_URI;
const coordinates = [77.5946, 12.9716];
const preferences = { inAppEnabled: false, smsEnabled: false, emailEnabled: false };

test('volunteer settings, private dispatch offers and assignment responses persist over HTTP', { skip: !uri, timeout: 30_000 }, async (t) => {
  assert.match(new URL(uri).pathname, /^\/oeja_rekha_(?:it|test)$/);
  const dbName = `oeja_volunteer_it_${new mongoose.Types.ObjectId()}`;
  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 5_000 });
  t.after(async () => {
    assert.equal(mongoose.connection.name, dbName);
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  process.env.JWT_ACCESS_SECRET ||= 'isolated-volunteer-integration-test-secret';
  await Promise.all([User.init(), Volunteer.init(), EmergencyRequest.init()]);

  const app = express();
  app.use(express.json());
  app.use('/volunteers', volunteerRoutes);
  app.use('/emergencies', emergencyRoutes);
  const server = app.listen(0, '127.0.0.1');
  const io = initSocket(server);
  t.after(() => io.close());
  await once(server, 'listening');
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const request = async (path, { method = 'GET', token, body, headers = {} } = {}) => {
    const response = await fetch(baseUrl + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  };
  const profile = (token) => request('/volunteers/profile', { token });
  const assignments = (token) => request('/volunteers/active-assignment', { token });

  const createVolunteer = async (index, online) => {
    const user = await User.create({
      firstName: 'Volunteer',
      lastName: 'Tester',
      email: `volunteer-${index}@example.test`,
      phone: `+91900001000${index}`,
      password: 'IntegrationPassword123!',
      role: 'Volunteer',
    });
    const token = signAccess(user, true);
    const [initial, empty] = await Promise.all([profile(token), assignments(token)]);
    assert.equal(initial.status, 200);
    assert.equal(initial.body.volunteer.isAvailable, false);
    assert.equal(initial.body.volunteer.lastLocationUpdatedAt, null);
    assert.deepEqual(empty.body, { assignment: null, offers: [] });
    if (online) {
      assert.equal((await request('/volunteers/preferences', { method: 'PUT', token, body: preferences })).status, 200);
      assert.equal((await request('/volunteers/location', { method: 'PUT', token, body: { type: 'Point', coordinates } })).status, 200);
      assert.equal((await request('/volunteers/availability', { method: 'PUT', token, body: { isAvailable: true } })).status, 200);
    }
    return { token, user };
  };

  const first = await createVolunteer(1, true);
  const second = await createVolunteer(2, true);
  const third = await createVolunteer(3, true);
  const outside = await createVolunteer(4, false);
  const saved = await Volunteer.findOne({ user: first.user._id }).lean();
  assert.equal(saved.isAvailable, true);
  assert.deepEqual(saved.location.coordinates, coordinates);
  assert.deepEqual(saved.notificationPreferences, preferences);

  const dispatch = () => request('/emergencies', {
    method: 'POST',
    body: {
      guestName: 'Guest Tester',
      guestPhone: '9000001234',
      location: { longitude: coordinates[0], latitude: coordinates[1] },
      resolvedAddress: '10 Test Street, Bengaluru',
      medicalSummary: 'Private test summary.',
      idempotencyKey: String(new mongoose.Types.ObjectId()),
    },
  });
  const emergency = await dispatch();
  assert.equal(emergency.status, 201);
  assert.equal(emergency.body.status, 'Notified');
  const id = emergency.body.emergencyId;
  const respond = (token, action) => request(`/emergencies/${id}/respond`, { method: 'POST', token, body: { action } });
  const offered = (await assignments(first.token)).body;
  assert.equal(offered.assignment, null);
  assert.equal(offered.offers[0].emergencyId, id);
  assert.deepEqual(Object.keys(offered.offers[0]).sort(), ['action', 'distanceKm', 'emergencyId', 'notifiedAt']);
  assert.deepEqual((await assignments(outside.token)).body.offers, []);
  assert.equal((await respond(outside.token, 'accept')).status, 403);

  assert.equal((await respond(first.token, 'acknowledge')).status, 200);
  assert.equal((await assignments(first.token)).body.offers[0].action, 'Acknowledged');
  assert.equal((await respond(third.token, 'decline')).status, 200);
  assert.deepEqual((await assignments(third.token)).body.offers, []);
  assert.equal((await respond(third.token, 'accept')).status, 409);

  const attempts = await Promise.all([respond(first.token, 'accept'), respond(second.token, 'accept')]);
  assert.deepEqual(attempts.map(({ status }) => status).sort(), [200, 409]);
  const [winner, other] = attempts[0].status === 200 ? [first, second] : [second, first];
  const accepted = (await assignments(winner.token)).body;
  assert.equal(accepted.assignment.medicalSummary, 'Private test summary.');
  assert.deepEqual((await assignments(other.token)).body, { assignment: null, offers: [] });
  assert.equal((await profile(winner.token)).body.volunteer.isOnAssignment, true);
  assert.equal((await profile(winner.token)).body.volunteer.isAvailable, false);
  assert.equal((await respond(winner.token, 'close')).status, 200);
  assert.equal((await profile(winner.token)).body.volunteer.activeEmergency, null);
  assert.equal((await EmergencyRequest.findById(id)).status, 'Closed');
  assert.equal((await respond(other.token, 'accept')).status, 409);

  const next = await dispatch();
  assert.equal(next.status, 201);
  assert.ok((await assignments(other.token)).body.offers.some((offer) => offer.emergencyId === next.body.emergencyId));
  const stopped = await request(`/emergencies/${next.body.emergencyId}/stop`, {
    method: 'PUT',
    headers: { 'x-emergency-tracking-key': next.body.trackingKey },
  });
  assert.equal(stopped.status, 200);
  assert.deepEqual((await assignments(other.token)).body.offers, []);
});
