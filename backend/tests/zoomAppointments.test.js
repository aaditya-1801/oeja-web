import test from 'node:test';
import assert from 'node:assert/strict';
import axios from 'axios';
import Appointment from '../models/Appointment.js';
import Doctor from '../models/Doctor.js';
import Patient from '../models/Patient.js';
import Notification from '../models/Notification.js';
import AskDocCheckout from '../models/AskDocCheckout.js';
import { bookAppointment, getAppointmentHostLink, getPatientAppointments, updateAppointmentStatus } from '../controllers/appointment.controller.js';
import { appointmentSlotStart, bookingDates } from '../utils/appointmentSlots.js';
import { zoomConfigured } from '../services/zoom.service.js';

const id = '507f1f77bcf86cd799439011';
const joined = 'https://us01web.zoom.us/j/12345678901?pwd=fixture';
const host = 'https://us01web.zoom.us/s/12345678901?zak=test';
const doctor = { _id: 'doctor', slotDuration: 45 };
const doctorUser = { _id: 'doctor-account' };
const request = (status = 'Accepted') => ({ params: { id }, body: { status }, user: doctorUser });
const response = () => ({
  code: 200, headers: {}, value: null,
  status(code) { this.code = code; return this; },
  set(name, value) { this.headers[name] = value; return this; },
  json(value) { this.value = value; return this; },
});
const query = (result) => {
  const promise = Promise.resolve(result);
  promise.select = () => promise;
  promise.sort = () => promise;
  promise.populate = () => promise;
  return promise;
};
const appointment = (fields) => new Appointment({
  _id: id, doctor: '507f1f77bcf86cd799439012', date: new Date('2029-02-21T00:00:00Z'),
  timeSlot: '09:00', mode: 'Online', ...fields,
});

test('Zoom appointments share a server-side provider and respect visit access', async (t) => {
  for (const [name, value] of Object.entries({
    ZOOM_ACCOUNT_ID: 'sample-account', ZOOM_CLIENT_ID: 'sample-client', ZOOM_CLIENT_SECRET: 'sample-secret',
    ZOOM_USER_ID: 'zoom-host@example.test', RAZORPAY_KEY_ID: 'rzp_test_example', RAZORPAY_KEY_SECRET: 'example-secret',
    RAZORPAY_MOCK: 'false',
  })) process.env[name] = value;
  process.env.ASKDOC_PUBLIC_API_BASE_URL = 'https://api.example.test/api';
  let zoomUnavailable = false;
  const providerCalls = [];
  const priorAdapter = axios.defaults.adapter;
  t.after(() => { axios.defaults.adapter = priorAdapter; });
  axios.defaults.adapter = async (config) => {
    providerCalls.push(config);
    if (config.url === 'https://zoom.us/oauth/token') {
      return { status: 200, data: { access_token: 'synthetic-token', expires_in: 3600 } };
    }
    if (zoomUnavailable) throw Object.assign(new Error('provider failure'), { response: { status: 502 } });
    return { status: 200, data: config.method === 'get'
      ? { start_url: host } : { id: 12345678901, join_url: joined, start_url: host, password: 'fixture' } };
  };

  await t.test('IST date and time stay aligned near midnight UTC', () => {
    assert.equal(bookingDates(new Date('2029-02-20T20:00:00Z'))[0], '2029-02-21');
    assert.equal(appointmentSlotStart('2029-02-21', '09:00').toISOString(), '2029-02-21T03:30:00.000Z');
  });

  await t.test('placeholder credentials reject online booking before a record is created', async () => {
    process.env.ZOOM_CLIENT_SECRET = 'your_zoom_secret';
    assert.equal(zoomConfigured(), false);
    const res = response();
    await bookAppointment({ body: { mode: 'Online' }, user: {} }, res);
    assert.equal(res.code, 503);
    assert.equal(providerCalls.length, 0);
    process.env.ZOOM_CLIENT_SECRET = 'sample-secret';
  });

  await t.test('online acceptance provisions one real meeting and does not disclose the host URL', async (ctx) => {
    const item = appointment({ startUrl: host });
    ctx.mock.method(Doctor, 'findOne', () => query(doctor));
    ctx.mock.method(Appointment, 'findOne', (filter) => {
      assert.equal(filter.doctor, doctor._id);
      return query(item);
    });
    ctx.mock.method(Notification, 'create', async (record) => assert.ok(!record.message.includes('zoom.us')));
    let updates = 0;
    ctx.mock.method(Appointment, 'updateOne', async (_filter, details) => {
      updates += 1;
      if (updates === 2) assert.equal(details.$set.meetingLink, joined);
      return { matchedCount: 1 };
    });
    const res = response();
    await updateAppointmentStatus(request(), res);
    assert.equal(res.code, 200);
    assert.equal(res.value.appointment.videoReady, true);
    assert.equal(res.value.appointment.meetingLink, joined);
    assert.equal(res.value.appointment.startUrl, undefined);
    const create = providerCalls.find(({ url }) => url.includes('/users/'));
    assert.equal(create.url, 'https://api.zoom.us/v2/users/zoom-host%40example.test/meetings');
    assert.deepEqual(JSON.parse(create.data), {
      topic: 'Oeja SwasthSetu video consultation', type: 2, start_time: '2029-02-21T03:30:00.000Z',
      duration: 5, timezone: 'UTC',
      settings: { waiting_room: true, join_before_host: false, participant_video: true, host_video: true, auto_recording: 'none', use_pmi: false },
    });
  });

  await t.test('provider failures preserve appointment state and clinic acceptance skips Zoom', async (ctx) => {
    let item = appointment({});
    zoomUnavailable = true;
    ctx.mock.method(Doctor, 'findOne', () => query(doctor));
    ctx.mock.method(Appointment, 'findOne', () => query(item));
    ctx.mock.method(Notification, 'create', async () => {});
    const updates = [];
    ctx.mock.method(Appointment, 'updateOne', async (_selector, change) => { updates.push(change); return { matchedCount: 1 }; });
    const online = response();
    await updateAppointmentStatus(request(), online);
    assert.equal(online.code, 503);
    assert.ok(!updates.some(({ $set }) => $set?.status === 'Accepted'));
    assert.equal(item.status, 'Scheduled');

    const count = providerCalls.length;
    item = appointment({ mode: 'Offline' });
    const clinic = response();
    await updateAppointmentStatus(request(), clinic);
    assert.equal(clinic.code, 200);
    assert.equal(clinic.value.appointment.videoReady, false);
    assert.equal(providerCalls.length, count);
    zoomUnavailable = false;
  });

  await t.test('patient responses hide host tokens, invalid meetings and closed links', async (ctx) => {
    ctx.mock.method(Patient, 'findOne', async () => ({ _id: 'patient' }));
    ctx.mock.method(Appointment, 'find', () => query([
      appointment({ status: 'Accepted', provider: 'zoom', meetingId: '12345678901', meetingLink: joined, startUrl: host }),
      appointment({ status: 'Accepted', provider: 'mock-zoom', meetingId: '12345678901', meetingLink: joined, startUrl: host }),
      appointment({ status: 'Cancelled', provider: 'zoom', meetingId: '12345678901', meetingLink: joined, startUrl: host }),
    ]));
    const res = response();
    await getPatientAppointments({ user: { _id: 'patient-user' } }, res);
    assert.deepEqual(res.value.map(({ meetingLink, startUrl }) => [meetingLink, startUrl]), [
      [joined, undefined], ['', undefined], ['', undefined],
    ]);
  });

  await t.test('only the assigned doctor can fetch a fresh host link', async (ctx) => {
    let owning = false;
    const item = appointment({ status: 'Accepted', provider: 'zoom', meetingId: '12345678901', meetingLink: joined });
    ctx.mock.method(Doctor, 'findOne', () => query({ _id: owning ? doctor._id : 'other-doctor' }));
    ctx.mock.method(Appointment, 'findOne', async ({ doctor: owner }) => owner === doctor._id ? item : null);
    ctx.mock.method(Appointment, 'exists', async () => true);
    ctx.mock.method(Appointment, 'updateOne', async (filter, update) => {
      assert.equal(filter.zoomEndsAt, null);
      assert.ok(update.$set.zoomCheckAt instanceof Date);
      return { matchedCount: 1 };
    });
    const outsider = response();
    const calls = providerCalls.length;
    await getAppointmentHostLink(request(), outsider);
    assert.equal(outsider.code, 404);
    assert.equal(providerCalls.length, calls);
    owning = true;
    const res = response();
    await getAppointmentHostLink(request(), res);
    assert.deepEqual(res.value, { url: host });
    assert.equal(res.headers['Cache-Control'], 'private, no-store');
    assert.equal(providerCalls.at(-1).url, 'https://api.zoom.us/v2/meetings/12345678901');
  });

  await t.test('paid AskDoc checkout uses the same provider and reuses the confirmed appointment', async (ctx) => {
    const { razorpayInstance } = await import('../services/payment.service.js');
    const { confirmCheckout } = await import('../services/askdocCheckout.service.js');
    const actor = { owner: 'guest:test', guestUser: 'guest' };
    const doctorId = '507f1f77bcf86cd799439012';
    const checkout = { _id: id, owner: actor.owner, doctor: doctorId, guestUser: 'guest',
      amount: 100, paymentId: 'pay_example', status: 'paid', expiresAt: new Date(Date.now() + 60_000) };
    let stored;
    const { default: transporter } = await import('../config/emailConfig.js');
    const mail = ctx.mock.method(transporter, 'sendMail', async () => { throw new Error('Mock SMTP unavailable'); });
    ctx.mock.method(Doctor, 'findOne', () => query({ user: { _id: 'doctor-user', email: 'doctor@example.test' } }));
    ctx.mock.method(AskDocCheckout, 'findOne', async () => checkout);
    ctx.mock.method(AskDocCheckout, 'findOneAndUpdate', async (_selector, { $set }) => Object.assign(checkout, $set));
    ctx.mock.method(AskDocCheckout, 'updateOne', async (_selector, fields) => { Object.assign(checkout, fields.$set); return { matchedCount: 1 }; });
    ctx.mock.method(Appointment, 'findById', () => query(stored));
    ctx.mock.method(Appointment, 'findOneAndUpdate', async (_selector, update) => { stored = { _id: id, ...update.$setOnInsert }; return stored; });
    ctx.mock.method(Notification, 'create', async () => {});
    ctx.mock.method(razorpayInstance.payments, 'fetch', async () => ({ id: 'pay_example', status: 'captured', amount: 100, currency: 'INR', amount_refunded: 0 }));
    const before = providerCalls.length;
    zoomUnavailable = true;
    await assert.rejects(() => confirmCheckout(actor, { checkoutId: id, doctorId }), { code: 'ASKDOC_CONFIRMATION_UNAVAILABLE' });
    assert.equal(checkout.status, 'paid');
    assert.equal(stored, undefined);
    assert.equal(mail.mock.callCount(), 0);
    zoomUnavailable = false;
    const result = await confirmCheckout(actor, { checkoutId: id, doctorId });
    assert.equal(result.status, 'confirmed');
    assert.equal(result.appointment.meetingLink, joined);
    assert.equal(stored.startUrl, undefined);
    assert.equal(result.appointment.startUrl, undefined);
    assert.deepEqual(await confirmCheckout(actor, { checkoutId: id, doctorId }), result);
    assert.equal(mail.mock.callCount(), 1);
    const [email] = mail.mock.calls[0].arguments;
    assert.equal(email.to, 'doctor@example.test');
    assert.match(email.subject, /AskDoc consultation/);
    assert.doesNotMatch(email.text, /demo|zoom\.us/);
    assert.equal(providerCalls.length, before + 2);
  });
});
