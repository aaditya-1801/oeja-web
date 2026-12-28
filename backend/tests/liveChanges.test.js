import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import ScanCase from '../models/ScanCase.js';
import { initSocket } from '../sockets/index.js';
import Patient from '../models/Patient.js';
import RekhaBooking from '../models/RekhaBooking.js';
import PatientFamilyAccess from '../models/PatientFamilyAccess.js';
import { publishChange } from '../sockets/liveChanges.js';

function socketSpy() {
  const events = [];
  return { events, to: (rooms) => ({ emit: (...args) => events.push({ rooms, args }) }) };
}

test('routine appointment worker writes do not notify clients', async () => {
  const io = socketSpy();
  await publishChange(io, 'Appointment', { doctor: 'doctor' }, 'appointment', ['updatedAt', 'zoomCheckAt']);
  await publishChange(io, 'RekhaBooking', {}, 'booking', ['updatedAt', '__v', 'assignmentNextActionAt']);
  await publishChange(io, 'Helper', {}, 'helper', ['updatedAt', 'currentLocation']);
  assert.deepEqual(io.events, []);
});

test('a GPS write targets the booking and its existing viewers instead of reloading booking lists', async t => {
  t.mock.method(Patient, 'find', () => ({ distinct: async () => ['patient-user'] }));
  t.mock.method(PatientFamilyAccess, 'distinct', async () => ['tracking-family']);
  const io = socketSpy();
  await publishChange(io, 'RekhaBooking', { bookedBy: 'booker', patient: 'patient' }, 'booking', ['tripTimer.lastKnownGps', 'updatedAt']);
  assert.deepEqual(io.events.length, 1);
  assert.deepEqual(io.events[0].args, ['app:changed', 'rekha-location', 'booking']);
  assert.deepEqual(new Set(io.events[0].rooms), new Set(['live:role:Admin', 'live:user:booker', 'live:user:patient-user', 'live:user:tracking-family']));
});

test('the chat event scopes reads to the booking and its participants', async t => {
  t.mock.method(Patient, 'find', () => ({ distinct: async () => ['patient-user'] }));
  t.mock.method(RekhaBooking, 'findById', () => ({
    select: () => ({ lean: async () => ({ bookedBy: 'booker', patient: 'patient' }) }),
  }));
  const family = t.mock.method(PatientFamilyAccess, 'distinct', async () => ['tracking-family']);
  const io = socketSpy();
  await publishChange(io, 'RekhaChatMessage', { booking: 'booking', text: 'private content' }, 'message');
  assert.equal(family.mock.callCount(), 0);
  assert.deepEqual(io.events, [{
    rooms: ['live:role:Admin', 'live:user:booker', 'live:user:patient-user'],
    args: ['app:changed', 'rekha-chat', 'booking'],
  }]);
});

test('an authenticated WebSocket receives multiple changes on the same connection', async (t) => {
  const { io: connect } = createRequire(new URL('../../frontend/package.json', import.meta.url))('socket.io-client');
  const originalSecret = process.env.JWT_SECRET;
  const secret = 'synthetic-live-tests-only';
  process.env.JWT_SECRET = secret;
  t.after(() => {
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  });

  const userId = 'aaaaaaaaaaaaaaaaaaaaaaaa';
  t.mock.method(User, 'findById', () => ({
    select: async () => ({ _id: userId, role: 'Patient', isActive: true, status: 'Approved' }),
  }));
  const server = createServer();
  const io = initSocket(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const socket = connect('http://127.0.0.1:' + server.address().port, {
    autoConnect: false,
    reconnection: false,
    transports: ['websocket'],
    auth: { token: jwt.sign({ id: userId, role: 'user' }, secret, { expiresIn: '1m' }), appLive: true },
  });
  t.after(async () => { socket.disconnect(); await io.close(); });
  const timeout = AbortSignal.timeout(5000);
  const connected = once(socket, 'connect', { signal: timeout });
  const rejected = once(socket, 'connect_error', { signal: timeout }).then(([error]) => { throw error; });
  socket.connect();
  await Promise.race([connected, rejected]);
  const id = socket.id;
  for (let iteration = 0; iteration < 2; iteration++) {
    const change = once(socket, 'app:changed', { signal: timeout });
    await publishChange(io, 'Notification', { recipient: userId }, 'notice');
    assert.deepEqual(await change, ['notifications']);
    assert.equal(socket.id, id);
  }
  assert.equal(socket.io.engine.transport.name, 'websocket');
});

test('scan case consents do not invalidate the personal Vault', async t => {
  t.mock.method(ScanCase, 'findById', () => ({
    select: () => ({ lean: async () => ({ patient: 'patient-user' }) }),
  }));
  const io = socketSpy();
  await publishChange(io, 'Consent', { case: 'scan-case', patient: 'patient-user' }, 'consent');
  assert.deepEqual(io.events, [{
    rooms: ['live:role:Admin', 'live:user:patient-user'],
    args: ['app:changed', 'scan', 'scan-case'],
  }]);
});

test('meeting link preparation updates the appointment without refreshing slots', async t => {
  t.mock.method(Patient, 'find', () => ({ distinct: async () => ['patient-user'] }));
  const io = socketSpy();
  await publishChange(io, 'Appointment', { patient: 'patient' }, 'appointment', ['meetingLink']);
  assert.deepEqual(io.events, [{
    rooms: ['live:user:patient-user'],
    args: ['app:changed', 'appointments'],
  }]);
});

test('inventory updates invalidate slots while hospital reservation locks stay internal', async () => {
  const io = socketSpy();
  await publishChange(io, 'Hospital', {}, 'hospital', ['bookingReservations.0.leaseUntil', 'bookingActivitySeq']);
  await publishChange(io, 'RekhaSlotInventory', { hospital: 'hospital' }, 'inventory', ['activeBookingIds', 'updatedAt']);
  assert.deepEqual(io.events, [{
    rooms: ['live:role:Patient', 'live:role:Admin'],
    args: ['app:changed', 'capacity', 'hospital', 'rekha-slots'],
  }]);
});
