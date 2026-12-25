import test from 'node:test';
import assert from 'node:assert/strict';
import axios from 'axios';
import AskDocCheckout from '../models/AskDocCheckout.js';
import Appointment from '../models/Appointment.js';
import Doctor from '../models/Doctor.js';
import Notification from '../models/Notification.js';
import transporter from '../config/emailConfig.js';
import { sendDueAppointmentReminders } from '../services/appointmentReminder.service.js';
import { latestDemoConsultation, startDemoConsultation } from '../services/askdocCheckout.service.js';

const doctorId = 'a'.repeat(24);
const patient = 'b'.repeat(24);
const actor = { owner: 'patient:' + patient, patient };
const input = { doctorId, expectedFee: 425, reference: 'demo-123456789', method: 'upi', symptoms: 'Example' };

test('demo checkout is rejected outside preview, including requests carrying a demo flag', async () => {
  process.env.ASKDOC_PREVIEW_MODE = 'false';
  await assert.rejects(startDemoConsultation(actor, { ...input, preview: true }), { code: 'ASKDOC_DEMO_DISABLED' });
});

test('demo checkout rejects cash and invalid references', async () => {
  process.env.ASKDOC_PREVIEW_MODE = 'true';
  await assert.rejects(startDemoConsultation(actor, { ...input, method: 'cash' }), { code: 'ASKDOC_INVALID_DEMO' });
  await assert.rejects(startDemoConsultation(actor, { ...input, reference: '' }), { code: 'ASKDOC_INVALID_DEMO' });
});

test('AskDoc schedules one patient meeting two minutes ahead and retries without another checkout', async t => {
  process.env.ASKDOC_PREVIEW_MODE = 'true';
  for (const key of ['ZOOM_ACCOUNT_ID', 'ZOOM_CLIENT_ID', 'ZOOM_CLIENT_SECRET', 'ZOOM_USER_ID']) process.env[key] = 'fixture';
  let checkout;
  let appointment;
  const calls = [];
  let failZoom = false;
  const link = 'https://us01web.zoom.us/j/123456789?pwd=example';
  const previous = axios.defaults.adapter;
  t.after(() => { axios.defaults.adapter = previous; });
  axios.defaults.adapter = async config => {
    if (config.url.endsWith('/oauth/token')) return { data: { access_token: 'fixture' } };
    if (failZoom) throw new Error("Fixture Zoom unavailable");
    calls.push(JSON.parse(config.data));
    return { data: { id: 123456789, join_url: link, start_url: 'host-only' } };
  };
  t.mock.method(AskDocCheckout, 'init', async () => {});
  t.mock.method(AskDocCheckout, 'updateMany', async () => {});
  t.mock.method(AskDocCheckout, 'findOne', filter => {
    if (filter.$or) return { sort: async () => filter.owner === actor.owner ? checkout : null };
    return checkout ?? null;
  });
  t.mock.method(AskDocCheckout, 'create', async data => {
    checkout = new AskDocCheckout({ ...data, createdAt: new Date() });
    await checkout.validate();
    return checkout;
  });
  t.mock.method(AskDocCheckout, 'findOneAndUpdate', async (filter, update) => {
    if (filter.lease) assert.equal(filter.lease, checkout.lease);
    checkout.set(update.$set);
    return checkout;
  });
  t.mock.method(AskDocCheckout, 'updateOne', async (filter, update) => {
    assert.equal(filter.lease, checkout.lease);
    checkout.set(update.$set || {});
    for (const key of Object.keys(update.$unset || {})) checkout.set(key, undefined);
    return { matchedCount: 1 };
  });
  t.mock.method(Doctor, 'findOne', () => ({
    populate: async () => ({ user: { _id: 'c'.repeat(24), firstName: 'Example', email: 'doctor@example.test' }, consultationFee: 425 }),
  }));
  t.mock.method(Appointment, 'exists', async () => false);
  t.mock.method(Appointment, 'findOneAndUpdate', async (filter, update) => {
    appointment = new Appointment({ ...filter, ...update.$setOnInsert });
    await appointment.validate();
    return appointment;
  });
  t.mock.method(Appointment, 'findById', () => ({ select: async () => appointment }));
  const notification = t.mock.method(Notification, 'create', async () => ({}));
  let statusAtSend;
  const mail = t.mock.method(transporter, 'sendMail', async () => {
    statusAtSend = checkout.status;
    return {};
  });
  await assert.rejects(startDemoConsultation(actor, { ...input, expectedFee: 100 }), { code: 'ASKDOC_FEE_CHANGED' });
  assert.equal(mail.mock.callCount(), 0);
  const before = Date.now();
  const verified = await startDemoConsultation(actor, { ...input, prepare: false });
  const after = Date.now();
  assert.equal(verified.status, 'preparing');
  assert.equal(verified.reference, input.reference);
  assert.equal(verified.amount, 42500);
  assert.equal(calls.length, 0);
  assert.equal((await latestDemoConsultation(actor)).id, verified.id);
  failZoom = true;
  const unavailable = await startDemoConsultation(actor, input);
  assert.equal(unavailable.id, verified.id);
  assert.equal(unavailable.startsAt, verified.startsAt);
  assert.ok(unavailable.setupError);
  assert.equal(mail.mock.callCount(), 0);
  failZoom = false;
  const first = await startDemoConsultation(actor, input);
  assert.equal(first.id, verified.id);
  assert.ok(Date.parse(first.startsAt) >= before + 120_000 && Date.parse(first.startsAt) <= after + 120_000);
  assert.equal(calls[0].start_time, first.startsAt);
  assert.equal(calls[0].duration, 30);
  assert.equal(calls[0].settings.join_before_host, false);
  assert.equal(appointment.date.toISOString(), first.startsAt);
  assert.equal(appointment.demoPayment.reference, input.reference);
  assert.equal(appointment.paymentVerified, false);
  assert.equal(checkout.paymentId, undefined);
  assert.equal(first.appointment.meetingLink, link);
  assert.equal(statusAtSend, 'confirmed');
  assert.equal(mail.mock.callCount(), 1);
  const [email] = mail.mock.calls[0].arguments;
  assert.equal(email.to, 'doctor@example.test');
  assert.match(email.subject, /AskDoc demo/);
  assert.ok(email.text.includes(appointment.timeSlot + ' IST'));
  assert.ok(email.text.includes(first.appointment.id));
  assert.match(email.text, /start Zoom/);
  assert.doesNotMatch(email.text, /host-only|zoom\.us|Example/);
  assert.equal(notification.mock.calls[0].arguments[0].recipient, 'c'.repeat(24));
  assert.doesNotMatch(JSON.stringify(first), /host-only/);
  const repeated = await startDemoConsultation(actor, input);
  assert.equal(repeated.id, first.id);
  assert.equal(mail.mock.callCount(), 1);
  assert.equal(notification.mock.callCount(), 1);
  assert.equal(calls.length, 1);
  assert.equal((await latestDemoConsultation(actor)).startsAt, first.startsAt);
  assert.equal(await latestDemoConsultation({ owner: 'another' }), null);
  appointment.status = 'Cancelled';
  assert.equal(await latestDemoConsultation(actor), null);
});

test('AskDoc reminders tell both parties to prepare now instead of waiting ten minutes', async t => {
  const now = new Date('2026-12-19T08:00:00Z');
  const visit = {
    testName: 'AskDoc consultation', mode: 'Online', date: new Date(now.getTime() + 120000), timeSlot: '13:32',
    doctor: { user: { _id: doctorId, firstName: 'Example' } }, patient: { user: patient },
  };
  t.mock.method(Appointment, 'find', () => ({ populate: () => ({ populate: async () => [visit] }) }));
  t.mock.method(Appointment, 'updateOne', async () => ({ modifiedCount: 1 }));
  const notifications = t.mock.method(Notification, 'create', async () => ({}));
  assert.equal(await sendDueAppointmentReminders(now), 2);
  for (const call of notifications.mock.calls) {
    assert.match(call.arguments[0].message, /1:32 PM IST. Please get ready now/);
    assert.doesNotMatch(call.arguments[0].message, /10 minutes/);
  }
});
