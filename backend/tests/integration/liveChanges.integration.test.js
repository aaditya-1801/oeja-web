import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import User from '../../models/User.js';
import Patient from '../../models/Patient.js';
import Doctor from '../../models/Doctor.js';
import Helper from '../../models/Helper.js';
import GuestUser from '../../models/GuestUser.js';
import Appointment from '../../models/Appointment.js';
import RekhaBooking from '../../models/RekhaBooking.js';
import RekhaAssignmentOffer from '../../models/RekhaAssignmentOffer.js';
import { initSocket } from '../../sockets/index.js';
import { watchLiveChanges } from '../../sockets/liveChanges.js';
import { signAccess } from '../../src/modules/auth/crypto.js';

const uri = process.env.MONGO_LIVE_TEST_URI;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const waitFor = async (fn, label) => {
  for (let n = 0; n < 100; n++) { if (fn()) return; await pause(50); }
  assert.fail('Timed out waiting for ' + label);
};

test('committed changes reach authorized live clients without exposing booking data', { skip: !uri, timeout: 30000 }, async t => {
  assert.match(uri, /^mongodb:\/\/127\.0\.0\.1:\d+\/oeja_live_test\?/);
  const { io: connect } = createRequire(new URL('../../../frontend/package.json', import.meta.url))('socket.io-client');
  process.env.JWT_SECRET = 'isolated-test-user-secret';
  process.env.JWT_ACCESS_SECRET = 'isolated-test-modern-secret';
  await mongoose.connect(uri, { monitorCommands: true });
  const server = createServer();
  const io = initSocket(server);
  const clients = [];
  let stop;
  t.after(async () => {
    clients.forEach(client => client.disconnect());
    await stop?.();
    await io.close();
    await mongoose.disconnect();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const id = () => new mongoose.Types.ObjectId();
  async function account(role) {
    const user = { _id: id(), role, status: 'Approved', isActive: true };
    if (role === 'Guest') await GuestUser.collection.insertOne({ _id: user._id, isVerified: true });
    else await User.collection.insertOne({ ...user, email: user._id + '@example.com', phone: String(user._id), authPhone: String(user._id) });
    if (role === 'Helper') await Helper.collection.insertOne({ _id: h, user: user._id, verificationStatus: 'Approved' });
    const token = role === 'Doctor' ? signAccess(user, true)
      : jwt.sign({ id: String(user._id), role: role === 'Guest' ? 'guest' : 'user' }, process.env.JWT_SECRET);
    const socket = connect('http://127.0.0.1:' + server.address().port, { auth: { token }, transports: ['websocket'] });
    clients.push(socket);
    const events = [];
    socket.on('app:changed', (...args) => events.push(args));
    await once(socket, 'connect');
    return { id: user._id, socket, events, received: topic => events.some(args => args[0] === topic) };
  }
  const h = id();
  const patient = await account('Patient');
  const other = await account('Patient');
  const doctor = await account('Doctor');
  const helper = await account('Helper');
  const guest = await account('Guest');
  const p = id(), d = id(), b = id();
  await Patient.collection.insertOne({ _id: p, user: patient.id });
  await Doctor.collection.insertOne({ _id: d, user: doctor.id, isOnline: false });
  let watching = false;
  mongoose.connection.getClient().on('commandSucceeded', event => {
    if (event.commandName === 'aggregate') watching = true;
  });
  stop = watchLiveChanges(io);
  await waitFor(() => watching, 'change stream');
  await Doctor.collection.updateOne({ _id: d }, { $set: { isOnline: true } });
  await waitFor(() => [patient, guest, doctor].every(c => c.received('doctors')), 'doctor availability');
  await Appointment.collection.insertOne({ patient: p, doctor: d });
  await waitFor(() => [patient, doctor].every(c => c.received('appointments')), 'appointment');
  await Helper.collection.updateOne({ _id: h }, { $set: { isOnline: true } });
  await waitFor(() => patient.received('helpers'), 'helper search');
  await RekhaBooking.collection.insertOne({ _id: b, patient: p, bookedBy: patient.id });
  await RekhaAssignmentOffer.collection.insertOne({ booking: b, eligibleHelpers: [h] });
  await waitFor(() => [patient, helper].every(c => c.received('rekha')), 'offer and booking');
  await RekhaBooking.collection.updateOne({ _id: b }, {
    $set: { 'tripTimer.lastKnownGps': { lat: 1, lng: 1 }, updatedAt: new Date() },
  });
  await waitFor(() => patient.received('rekha-location'), 'scoped GPS update');
  assert.deepEqual(patient.events.find(args => args[0] === 'rekha-location'), ['rekha-location', String(b)]);
  for (const c of [other, guest]) {
    assert.equal(c.received('rekha-location'), false);
    assert.equal(c.received('appointments'), false);
    assert.equal(c.received('rekha'), false);
  }
  for (const c of [patient, guest, other, doctor, helper]) {
    assert.ok(c.events.every(([topic, resource, ...rest]) => typeof topic === 'string' &&
      (resource === undefined || /^[a-f0-9]{24}$/i.test(resource)) && rest.length === 0));
  }
});
