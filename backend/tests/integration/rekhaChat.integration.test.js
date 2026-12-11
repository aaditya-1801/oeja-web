import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import express from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EventEmitter, once } from 'node:events';
import User from '../../models/User.js';
import Patient from '../../models/Patient.js';
import Helper from '../../models/Helper.js';
import RekhaBooking from '../../models/RekhaBooking.js';
import RekhaSlotInventory from '../../models/RekhaSlotInventory.js';
import PatientFamilyAccess from '../../models/PatientFamilyAccess.js';
import VisitStep from '../../models/VisitStep.js';
import RekhaAssignmentOffer from '../../models/RekhaAssignmentOffer.js';
import RekhaOperationsAlert from '../../models/RekhaOperationsAlert.js';
import RekhaComplaint from '../../models/RekhaComplaint.js';
import RekhaPayment from '../../models/RekhaPayment.js';
import Notification from '../../models/Notification.js';

const uri = process.env.MONGO_REKHA_TEST_URI;
const syntheticPdf = Buffer.from('%PDF-1.4\n% Synthetic integration fixture\n%%EOF');
const syntheticPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aF/sAAAAASUVORK5CYII=', 'base64');

test('Rekha participants share authenticated history, private files and atomic QR decisions', { timeout: 45_000 }, async (t) => {
  assert.ok(uri, 'MONGO_REKHA_TEST_URI must be a disposable MongoDB replica set');
  assert.match(uri, /oeja_rekha_(it|test)/);
  process.env.JWT_SECRET ||= 'disposable-only-rekha-chat-integration-secret';
  process.env.VAULT_STORAGE_MODE = 'local';
  const storageDir = await mkdtemp(join(tmpdir(), 'rekha-chat-files-'));
  process.env.VAULT_LOCAL_STORAGE_DIR = storageDir;
  t.after(() => rm(storageDir, { recursive: true, force: true }));
  const { default: rekhaRoutes } = await import('../../routes/rekha.routes.js');
  const { initSocket } = await import('../../sockets/index.js');
  const { notifyRekhaChatReady } = await import('../../services/rekhaNotification.service.js');
  const dbName = `oeja_rekha_test_chat_${process.pid}`;
  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 5_000 });
  t.after(async () => {
    try { await mongoose.connection.dropDatabase(); } finally { await mongoose.disconnect(); }
  });

  async function account(firstName, role, number) {
    const user = await User.create({
      firstName, lastName: 'Synthetic', role, phone: `+91900999000${number}`,
      email: `rekha-chat-${number}@example.test`, password: 'Synthetic-only-pass-42!',
    });
    return {
      user,
      token: jwt.sign({ id: user.id, role }, process.env.JWT_SECRET, { expiresIn: '5m' }),
      helper: role === 'Helper' ? await Helper.create({ user: user._id, verificationStatus: 'Approved' }) : undefined,
    };
  }
  const booker = await account('Booker', 'Patient', 1);
  const worker = await account('Worker', 'Helper', 2);
  const outsider = await account('Other', 'Patient', 3);
  const replacement = await account('Replacement', 'Helper', 4);
  await Promise.all([RekhaBooking, RekhaSlotInventory, PatientFamilyAccess, VisitStep,
    RekhaAssignmentOffer, RekhaOperationsAlert].map((model) => model.createIndexes()));
  const patient = await Patient.create({ user: booker.user._id });
  const makeBooking = () => RekhaBooking.create({
    patient: patient._id, bookedBy: booker.user._id, helper: worker.helper._id,
    date: '2030-06-01', slotStart: '10:00', durationCode: 'half_day', durationMinutes: 30,
    status: 'confirmed', capacityReservationState: 'held', visitStatus: 'assigned',
  });
  const booking = await makeBooking();
  const otherBooking = await makeBooking();

  const app = express();
  app.use(express.json());
  app.use('/api/rekha', rekhaRoutes);
  const server = createServer(app);
  const sockets = initSocket(server);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => { await sockets.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const endpoint = (id, suffix) => `${base}/api/rekha/bookings/${id}/chat${suffix}`;

  async function request(actor, suffix = '', options = {}) {
    const { body, key, id = booking.id } = options;
    const headers = {};
    if (actor) headers.Authorization = `Bearer ${actor.token}`;
    if (key) headers['Idempotency-Key'] = key;
    if (body && !(body instanceof FormData)) headers['Content-Type'] = 'application/json';
    return fetch(endpoint(id, suffix), {
      method: body ? 'POST' : 'GET', headers, body: body instanceof FormData ? body : body && JSON.stringify(body),
      signal: AbortSignal.timeout(5_000),
    });
  }

  async function openSocket(actor) {
    const socket = new EventEmitter();
    const ws = new WebSocket(base.replace('http:', 'ws:') + '/socket.io/?EIO=4&transport=websocket');
    socket.disconnect = () => ws.close();
    t.after(socket.disconnect);
    ws.addEventListener('message', ({ data }) => {
      if (data.startsWith('0')) ws.send('40' + JSON.stringify({ token: actor.token }));
      else if (data === '2') ws.send('3');
      else if (data.startsWith('40')) socket.emit('connect', JSON.parse(data.slice(2)).sid);
      else if (data.startsWith('42')) socket.emit(...JSON.parse(data.slice(2)));
    });
    const signal = AbortSignal.timeout(5_000);
    const [id] = await once(socket, 'connect', { signal });
    ws.send('42' + JSON.stringify(['join', actor.user.id]));
    // Use the server's room state as a barrier before sending chat traffic.
    for (let i = 0; i < 50; i += 1) {
      if (sockets.sockets.adapter.rooms.get(actor.user.id)?.has(id)) return socket;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    socket.disconnect();
    throw new Error('Authenticated account socket did not join');
  }

  assert.equal((await (await request(booker)).json()).mode, 'waiting');
  assert.equal((await request(booker, '', { body: { text: 'Too early' } })).status, 409);
  assert.equal((await request(outsider)).status, 403);
  assert.equal((await request(null)).status, 401);
  assert.equal((await request(replacement)).status, 403);
  await RekhaBooking.updateOne({ _id: booking._id }, { visitStatus: 'checked_in', meetingCodeVerifiedAt: new Date() });
  assert.equal((await (await request(booker)).json()).mode, 'waiting');
  const started = await RekhaBooking.findByIdAndUpdate(booking.id, { visitStatus: 'in_progress', visitStartedAt: new Date() }, { new: true }).select('+meetingCodeVerifiedAt');
  await notifyRekhaChatReady(started);
  await notifyRekhaChatReady(started);
  assert.equal(await Notification.countDocuments({ type: 'RekhaChatReady' }), 1);
  assert.equal((await (await request(booker)).json()).mode, 'active');
  const bookingDetails = await fetch(`${base}/api/rekha/bookings/${booking.id}`, {
    headers: { Authorization: `Bearer ${booker.token}` },
  });
  assert.equal(bookingDetails.status, 200);
  const { booking: publicDetails } = await bookingDetails.json();
  assert.equal(publicDetails.chatMode, 'active');
  assert.equal(publicDetails.meetingCodeVerifiedAt, undefined);

  const bookerSocket = await openSocket(booker);
  const workerSocket = await openSocket(worker);
  const outsiderSocket = await openSocket(outsider);
  let outsiderEvents = 0;
  outsiderSocket.on('rekha:chat_message', () => { outsiderEvents += 1; });
  const workerEvent = once(workerSocket, 'rekha:chat_message', { signal: AbortSignal.timeout(5_000) });
  const key = 'synthetic-rekha-command-1';
  const results = await Promise.all([
    request(booker, '', { body: { text: 'Booker update' }, key }),
    request(booker, '', { body: { text: 'Booker update' }, key }),
  ]);
  assert.deepEqual(results.map((response) => response.status), [201, 201]);
  const [first, second] = await Promise.all(results.map(async (response) => (await response.json()).message));
  assert.equal(first._id, second._id);
  assert.deepEqual(await workerEvent, [{ bookingId: booking.id }]);
  assert.equal((await request(booker, '', { body: { text: 'Changed retry' }, key })).status, 409);
  assert.equal((await (await request(worker)).json()).unreadCount, 1);
  assert.deepEqual((await (await request(worker)).json()).unreadMessageIds, [first._id]);
  assert.equal((await request(worker, '/read', { body: { messageIds: [first._id] } })).status, 204);
  assert.equal((await (await request(worker)).json()).unreadCount, 0);
  assert.equal((await (await request(booker, '', { id: otherBooking.id })).json()).messages.length, 0);

  const bookerEvent = once(bookerSocket, 'rekha:chat_message', { signal: AbortSignal.timeout(5_000) });
  const document = new FormData();
  document.append('attachment', new Blob([syntheticPdf], { type: 'application/pdf' }), 'synthetic-report.pdf');
  document.append('text', 'Worker update');
  const documentResponse = await request(worker, '', { body: document });
  assert.equal(documentResponse.status, 201);
  const { message: report } = await documentResponse.json();
  assert.deepEqual(await bookerEvent, [{ bookingId: booking.id }]);
  assert.equal(report.hasAttachment, true);
  assert.equal(report.attachmentKey, undefined);
  const wrongFile = new FormData();
  wrongFile.append('attachment', new Blob(['fake'], { type: 'application/pdf' }), 'invalid.pdf');
  assert.equal((await request(worker, '', { body: wrongFile })).status, 400);
  const filePath = `/${report._id}/files/attachment`;
  const download = await request(booker, filePath);
  assert.equal(download.status, 200);
  assert.equal(download.headers.get('content-type'), 'application/pdf');
  assert.equal(download.headers.get('cache-control'), 'private, no-store');
  assert.equal(download.headers.get('access-control-expose-headers'), 'Content-Disposition');
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), syntheticPdf);
  assert.equal((await request(outsider, filePath)).status, 403);
  assert.equal((await request(booker, filePath, { id: otherBooking.id })).status, 404);

  async function qrRequest() {
    const form = new FormData();
    form.append('messageType', 'qr_payment_request');
    form.append('qrPayment', JSON.stringify({ payeeName: 'Synthetic Hospital', amountPaise: 2500, purpose: 'Synthetic test' }));
    form.append('qrImage', new Blob([syntheticPng], { type: 'image/png' }), 'synthetic-qr.png');
    const response = await request(worker, '', { body: form });
    assert.equal(response.status, 201);
    return (await response.json()).message;
  }
  const qr = await qrRequest();
  assert.equal(qr.qrPayment.hasImage, true);
  assert.deepEqual(Buffer.from(await (await request(booker, `/${qr._id}/files/qr`)).arrayBuffer()), syntheticPng);
  assert.equal((await request(worker, `/${qr._id}/qr-action`, { body: { action: 'approve' } })).status, 403);
  const qrEvent = once(workerSocket, 'rekha:qr_updated', { signal: AbortSignal.timeout(5_000) });
  const outcomes = await Promise.all([1, 2].map(() => request(booker, `/${qr._id}/qr-action`, { body: { action: 'approve' } })));
  assert.deepEqual(outcomes.map(({ status }) => status).sort(), [200, 409]);
  assert.deepEqual(await qrEvent, [{ bookingId: booking.id }]);
  assert.equal(await RekhaPayment.countDocuments({ booking: booking._id }), 0);
  const receipt = new FormData();
  receipt.append('receipt', new Blob([syntheticPdf], { type: 'application/pdf' }), 'synthetic-receipt.pdf');
  receipt.append('action', 'attach_receipt');
  assert.equal((await request(worker, `/${qr._id}/qr-action`, { body: receipt })).status, 200);
  assert.equal((await request(booker, `/${qr._id}/files/receipt`)).status, 200);
  for (const [action, status] of [['reject', 'rejected'], ['flag_fake_qr', 'flagged_fake_qr']]) {
    const pending = await qrRequest();
    const response = await request(booker, `/${pending._id}/qr-action`, { body: { action } });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).message.qrPayment.status, status);
  }
  assert.equal(await RekhaComplaint.countDocuments({ booking: booking._id }), 1);

  workerSocket.disconnect();
  const missed = await request(booker, '', { body: { text: 'Catch up after reconnect' } });
  assert.equal(missed.status, 201);
  const reconnected = await openSocket(worker);
  assert.ok((await (await request(worker)).json()).messages.some(({ text }) => text === 'Catch up after reconnect'));
  for (let i = 0; i < 46; i += 1) await request(worker, '', { body: { text: `Synthetic page filler ${i}` } });
  const latest = await (await request(booker)).json();
  const earlier = await (await request(booker, `?before=${latest.nextCursor}`)).json();
  assert.equal(latest.messages.length, 50);
  assert.ok(earlier.messages.some(({ _id }) => _id === first._id));
  assert.equal(new Set([...earlier.messages, ...latest.messages].map(({ _id }) => _id)).size, earlier.messages.length + 50);

  const oldWorkerQr = await qrRequest();
  await RekhaBooking.updateOne({ _id: booking._id }, { helper: replacement.helper._id });
  assert.equal((await request(worker)).status, 403);
  assert.equal((await request(worker, filePath)).status, 403);
  assert.equal((await request(replacement)).status, 200);
  assert.equal((await request(booker, `/${oldWorkerQr._id}/qr-action`, { body: { action: 'approve' } })).status, 409);
  await RekhaBooking.updateOne({ _id: booking._id }, { visitStatus: 'completed' });
  assert.equal((await (await request(booker)).json()).mode, 'read_only');
  assert.equal((await request(replacement, '', { body: { text: 'Too late' } })).status, 409);
  assert.ok((await (await request(replacement)).json()).messages.length);
  await RekhaBooking.updateOne({ _id: booking._id }, { status: 'cancelled', helper: null });
  const cancelled = await (await request(booker)).json();
  assert.equal(cancelled.mode, 'read_only');
  assert.ok(cancelled.messages.length);
  assert.equal((await request(replacement)).status, 403);
  assert.equal(outsiderEvents, 0);
  for (const socket of [bookerSocket, reconnected, outsiderSocket]) socket.disconnect();
});
