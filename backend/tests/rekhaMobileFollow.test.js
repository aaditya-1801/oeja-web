import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { initSocket } from '../sockets/index.js';
import { notifyRekhaMilestone } from '../services/rekhaNotification.service.js';
import mongoose from 'mongoose';
import RekhaBooking from '../models/RekhaBooking.js';
import RekhaChatMessage from '../models/RekhaChatMessage.js';
import Notification from '../models/Notification.js';
import Helper from '../models/Helper.js';
import VisitStep from '../models/VisitStep.js';
import RekhaPayment from '../models/RekhaPayment.js';
import PricingConfigState from '../models/PricingConfigState.js';
import { assertConversation, listBookingChatMessages, sendBookingChatMessage, respondToQrPaymentRequest, markBookingChatRead, rekhaChatMode } from '../services/rekhaChat.service.js';
import { advanceBlueprintVisitStatus } from '../services/rekhaVisit.service.js';

const id = () => new mongoose.Types.ObjectId();
const query = (data) => ({ session() { return this; }, select() { return this; }, populate() { return this; }, sort() { return this; }, limit() { return this; }, lean: async () => data });

test('booker, actual recipient and assigned helper can open chat; other users and recipient payment decisions are rejected', async (t) => {
  const booker = id(), recipient = id(), helper = id(), bookingId = id();
  const booking = { _id: bookingId, bookedBy: booker, patient: { _id: id(), user: recipient }, helper: { _id: id(), user: helper }, status: 'confirmed', visitStatus: 'met_patient', visitStartedAt: new Date(), meetingCodeVerifiedAt: new Date() };
  t.mock.method(RekhaBooking, 'findById', () => query(booking));
  for (const user of [{ _id: booker, role: 'Patient' }, { _id: recipient, role: 'Patient' }, { _id: helper, role: 'Helper' }]) {
    assert.equal(await assertConversation({ bookingId: String(bookingId), user }), booking);
  }
  await assert.rejects(assertConversation({ bookingId: String(bookingId), user: { _id: id(), role: 'Patient' } }), { status: 403 });
  await assert.rejects(respondToQrPaymentRequest({ bookingId: String(bookingId), messageId: String(id()), user: { _id: recipient, role: 'Patient' }, action: 'approve' }), { status: 403 });
  const notifications = [];
  const messages = [];
  t.mock.method(mongoose.connection, 'transaction', async (callback) => callback({}));
  t.mock.method(RekhaBooking, 'updateOne', async () => ({ modifiedCount: 1 }));
  t.mock.method(RekhaChatMessage, 'findById', () => query(null));
  t.mock.method(RekhaChatMessage, 'create', async ([message]) => { messages.push(message); return [{ toObject: () => message, _id: message._id }]; });
  t.mock.method(Notification, 'create', async (rows) => { notifications.push(...rows); return rows; });
  const sent = await sendBookingChatMessage({ bookingId: String(bookingId), user: { _id: helper, role: 'Helper' }, text: 'Synthetic receipt update', idempotencyKey: 'synthetic-message-1' });
  assert.equal(sent.text, 'Synthetic receipt update');
  assert.deepEqual(notifications.map((n) => String(n.recipient)).sort(), [String(booker), String(recipient)].sort());
  assert.equal(new Set(notifications.map((n) => String(n._id))).size, 2);
  t.mock.method(RekhaChatMessage, 'find', () => query(messages));
  t.mock.method(RekhaChatMessage, 'countDocuments', async () => 0);
  t.mock.method(Notification, 'countDocuments', async () => 1);
  t.mock.method(Notification, 'find', (filter) => query(notifications.filter((n) => String(n.recipient) === String(filter.recipient) && filter._id.$in.includes(String(n._id)))));
  const page = await listBookingChatMessages({ bookingId: String(bookingId), user: { _id: recipient, role: 'Patient' } });
  assert.equal(page.mode, 'active');
  assert.equal(page.canManagePayments, false);
  assert.deepEqual(page.unreadMessageIds, [String(sent._id)]);
  t.mock.method(Notification, 'updateMany', async (filter) => {
    const notification = notifications.find((n) => String(n.recipient) === String(recipient));
    assert.equal(String(filter.recipient), String(recipient));
    assert.ok(filter._id.$in.includes(String(notification._id)));
  });
  await markBookingChatRead({ bookingId: String(bookingId), user: { _id: recipient, role: 'Patient' }, messageIds: [String(sent._id)] });
  await sendBookingChatMessage({ bookingId: String(bookingId), user: { _id: recipient, role: 'Patient' }, text: 'Synthetic reply', idempotencyKey: 'synthetic-message-2' });
  assert.equal(messages.length, 2);
  assert.ok(notifications.some((n) => String(n.recipient) === String(helper)));
  assert.equal(rekhaChatMode({ ...booking, tripTimer: { endedAt: new Date() } }), 'read_only');
});

test('leaving keeps the timer running; safe drop confirmation enables one completion and bill', async (t) => {
  const bookingId = id(), helperId = id(), actorUserId = id();
  const start = new Date('2026-12-22T06:00:00Z');
  const now = () => new Date('2026-12-22T08:00:00Z');
  const booking = { _id: bookingId, bookedBy: id(), patient: { user: id() }, helper: helperId, status: 'confirmed', visitStatus: 'at_hospital', serviceType: 'hospital_visit', dropAddress: { text: '' }, visitStartedAt: start, tripTimer: { startedAt: start }, insurance: { coverStatus: 'active' }, expectedHours: 2, addons: [], priceSnapshot: { totalAmountPaise: 20000 } };
  const updates = [], steps = [];
  t.mock.method(RekhaBooking, 'findOne', () => ({ select: async () => booking }));
  t.mock.method(RekhaBooking, 'findOneAndUpdate', (filter, change) => {
    assert.equal(filter.visitStatus, booking.visitStatus);
    assert.equal(filter['tripTimer.endedAt'], null);
    updates.push(change.$set);
    for (const [key, value] of Object.entries(change.$set)) {
      const [a,b] = key.split('.');
      if (b) (booking[a] ||= {})[b] = value;
      else booking[a] = value;
    }
    return query(booking);
  });
  t.mock.method(VisitStep, 'create', async (step) => { steps.push(step.step); return step; });
  t.mock.method(PricingConfigState, 'findById', () => query(null));
  t.mock.method(RekhaPayment, 'find', () => query([]));
  const increment = t.mock.method(Helper, 'updateOne', async () => ({ modifiedCount: 1 }));
  const args = { bookingId, helperId, actorUserId, now };
  await assert.rejects(advanceBlueprintVisitStatus({ ...args, targetStatus: 'service_ended', dropConfirmed: true, dropLocation: 'Agreed address' }), { code: 'REKHA_VISIT_CONFLICT' });
  await advanceBlueprintVisitStatus({ ...args, targetStatus: 'leaving' });
  assert.deepEqual(updates[0], { visitStatus: 'leaving' });
  assert.equal(booking.tripTimer.endedAt, undefined);
  assert.equal(booking.insurance.coverStatus, 'active');
  assert.equal(increment.mock.callCount(), 0);
  await assert.rejects(advanceBlueprintVisitStatus({ ...args, targetStatus: 'service_ended' }), { code: 'REKHA_VISIT_CONFLICT' });
  await assert.rejects(advanceBlueprintVisitStatus({ ...args, targetStatus: 'service_ended', dropConfirmed: true }), { code: 'REKHA_VISIT_CONFLICT' });
  await advanceBlueprintVisitStatus({ ...args, targetStatus: 'service_ended', dropConfirmed: true, dropLocation: 'Agreed address' });
  assert.equal(booking.visitStatus, 'service_ended');
  assert.deepEqual(booking.dropConfirmedAt, now());
  assert.equal(booking.dropAddress.text, 'Agreed address');
  assert.deepEqual(booking.tripTimer.endedAt, now());
  assert.equal(booking.tripTimer.elapsedMinutes, 120);
  assert.equal(booking.insurance.coverStatus, 'closed');
  assert.ok(booking.finalBill.computedAt);
  assert.equal(increment.mock.callCount(), 1);
  assert.deepEqual(steps, ['leaving', 'service_ended']);
  await assert.rejects(advanceBlueprintVisitStatus({ ...args, targetStatus: 'service_ended', dropConfirmed: true, dropLocation: 'Agreed address' }), { code: 'REKHA_VISIT_CONFLICT' });
  assert.equal(increment.mock.callCount(), 1);
});

test('report delivery and park walk use service-specific completion rules', async (t) => {
  const bookingId = id(), helperId = id(), actorUserId = id();
  const start = new Date('2026-12-22T06:00:00Z');
  const now = () => new Date('2026-12-22T08:00:00Z');
  const booking = { _id: bookingId, bookedBy: id(), patient: { user: id() }, helper: helperId, status: 'confirmed',
    visitStatus: 'checked_in', meetingCodeVerifiedAt: start, serviceType: 'report_pickup',
    dropAddress: { text: 'Delivery address' }, expectedHours: 2, tripTimer: {}, insurance: {}, addons: [] };
  t.mock.method(RekhaBooking, 'findOne', () => ({ select: async () => booking }));
  t.mock.method(RekhaBooking, 'findOneAndUpdate', (filter, change) => {
    assert.equal(filter.visitStatus, booking.visitStatus);
    for (const [key, value] of Object.entries(change.$set)) {
      const [a,b] = key.split('.');
      if (b) (booking[a] ||= {})[b] = value;
      else booking[a] = value;
    }
    return query(booking);
  });
  const visitSteps = [];
  t.mock.method(VisitStep, 'create', async (step) => { visitSteps.push(step); return step; });
  t.mock.method(Notification, 'updateOne', async () => ({ upsertedCount: 0 }));
  t.mock.method(PricingConfigState, 'findById', () => query(null));
  t.mock.method(RekhaPayment, 'find', () => query([]));
  t.mock.method(Helper, 'updateOne', async () => ({ modifiedCount: 1 }));
  const args = { bookingId, helperId, actorUserId, now };
  const advance = (targetStatus, extra = {}) => advanceBlueprintVisitStatus({ ...args, targetStatus, ...extra });
  await advance('met_patient');
  assert.ok(booking.tripTimer.startedAt);
  assert.equal(booking.travelLog, undefined);
  await assert.rejects(advance('leaving'), { code: 'REKHA_VISIT_CONFLICT' });
  await advance('at_hospital');
  await advance('leaving');
  assert.equal(booking.visitStatus, 'leaving');
  assert.equal(visitSteps.at(-1).note, 'Reports collected and delivery started.');
  assert.equal(booking.tripTimer.endedAt, undefined);
  await assert.rejects(advance('service_ended'), { code: 'REKHA_VISIT_CONFLICT' });
  await advance('service_ended', { dropConfirmed: true });
  assert.equal(booking.dropAddress.text, 'Delivery address');
  assert.ok(booking.tripTimer.endedAt);
  Object.assign(booking, { serviceType: 'park_walk', visitStatus: 'checked_in', completedAt: null, visitStartedAt: null, tripTimer: {}, travelLog: undefined, insurance: {} });
  await advance('met_patient');
  assert.equal(booking.travelLog, undefined);
  await assert.rejects(advance('at_hospital'), { code: 'REKHA_VISIT_CONFLICT' });
  await advance('service_ended');
  assert.ok(booking.tripTimer.endedAt);
  assert.equal(booking.insurance.coverStatus, 'closed');
});

test('a visit milestone is published to booker, recipient and assigned helper', async (t) => {
  const bookingId = id(), booker = id(), recipient = id(), helper = id();
  const io = initSocket(createServer());
  const emissions = [];
  t.mock.method(io, 'to', (rooms) => ({ emit: (event, payload) => emissions.push({ rooms, event, payload }) }));
  try {
    await notifyRekhaMilestone({ booking: { _id: bookingId, bookedBy: booker, patient: { user: recipient }, serviceType: 'report_pickup' }, actorUserId: helper, step: 'test_done' });
    assert.equal(emissions.length, 1);
    assert.equal(emissions[0].event, 'rekha:status_update');
    assert.equal(emissions[0].payload.label, 'Reports collected');
    for (const actor of [booker, recipient, helper]) assert.ok(emissions[0].rooms.includes(String(actor)));
  } finally {
    await io.close();
  }
});
