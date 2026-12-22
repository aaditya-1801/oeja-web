import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import axios from 'axios';
import Appointment from '../models/Appointment.js';
import Patient from '../models/Patient.js';
import Payment from '../models/Payment.js';
import transporter from '../config/emailConfig.js';
import { bookAppointmentSchema } from '../validations/appointment.validation.js';
import { confirmationMail, deliverNextConfirmation } from '../services/appointmentConfirmation.service.js';

const link = 'https://us02web.zoom.us/j/123456789?pwd=example';
const clinic = {
  _id: 'a'.repeat(24), mode: 'Offline', status: 'Scheduled',
  date: new Date('2035-01-14'), timeSlot: '09:30', durationMinutes: 10, consultationFee: 400,
  patient: { user: { firstName: 'Patient', email: 'patient@example.test' } },
  doctor: { user: { firstName: 'Test', lastName: 'Doctor' }, clinicName: 'Test Clinic', clinicAddress: '12 Test Road' },
  demoPayment: { reference: 'demo-87654321', method: 'cash' },
};

test('clinic checkout accepts cash and sends only a clearly labeled simulated receipt', () => {
  const input = { doctorId: clinic._id, mode: 'Offline', date: clinic.date, timeSlot: clinic.timeSlot,
    expectedFee: 400, durationMinutes: 10, demoPayment: clinic.demoPayment };
  assert.ifError(bookAppointmentSchema.validate(input).error);
  assert.ok(bookAppointmentSchema.validate({ ...input, mode: 'Online' }).error);
  const mail = confirmationMail({ ...clinic, meetingLink: link });
  assert.equal(mail.to.address, 'patient@example.test');
  assert.match(mail.subject, /Demo payment successful/);
  for (const text of ['Test Clinic', '12 Test Road', 'No money was charged', '2035-01-14 at 09:30 IST', '400.00']) {
    assert.ok(mail.text.includes(text));
  }
  assert.doesNotMatch(mail.text, /zoom/i);
  assert.match(mail.html, /awaiting doctor approval/);
  const accepted = confirmationMail({ ...clinic, status: 'Accepted',
    doctor: { ...clinic.doctor, clinicName: '<b>clinic</b>' } }, true);
  assert.match(accepted.html, /&lt;b&gt;clinic/);
  assert.match(accepted.text, /doctor has approved/);
  assert.doesNotMatch(accepted.html, /awaiting doctor approval|zoom/i);
  assert.notEqual(accepted.messageId, mail.messageId);
});

test('Gmail retries preserve the stored meeting and include only the participant link', async t => {
  const online = { ...clinic, mode: 'Online', paymentVerified: true, demoPayment: undefined,
    meetingId: '123456789', provider: 'zoom', meetingLink: link, startUrl: 'private-host-url', confirmationAttempts: 1 };
  let claimed = false;
  let sent = false;
  let retry;
  t.mock.method(Appointment, 'findOneAndUpdate', (filter) => ({
    async select() {
      if (claimed || sent || retry > filter.confirmationDueAt.$lte) return null;
      claimed = true;
      return online;
    },
  }));
  t.mock.method(Appointment, 'findOne', () => ({ populate() { return { populate: async () => online }; } }));
  t.mock.method(Appointment, 'updateOne', async (filter, update) => {
    assert.equal(filter._id, online._id);
    retry = update.$set.confirmationDueAt;
    sent = !!update.$set.confirmationSentAt;
    claimed = false;
  });
  const messages = [];
  t.mock.method(transporter, 'sendMail', async mail => {
    messages.push(mail);
    if (messages.length === 1) throw new Error('temporary SMTP failure');
  });
  const now = new Date();
  await deliverNextConfirmation(now);
  assert.ok(retry > now);
  assert.equal(sent, false);
  await deliverNextConfirmation(retry);
  assert.equal(sent, true);
  assert.equal(await deliverNextConfirmation(), false);
  assert.equal(messages.length, 2);
  assert.equal(messages[0].messageId, messages[1].messageId);
  assert.match(messages[1].subject, /^Payment successful/);
  assert.ok(messages[1].text.includes(link));
  assert.doesNotMatch(messages[1].text, /private-host-url|Test Clinic|simulation/);
});

test('verified capture queues one receipt and provisions the selected time once across retries', async t => {
  process.env.RAZORPAY_KEY_ID = 'rzp_test_fixture';
  process.env.RAZORPAY_KEY_SECRET = 'fixture';
  process.env.RAZORPAY_MOCK = 'false';
  for (const key of ['ZOOM_ACCOUNT_ID', 'ZOOM_CLIENT_ID', 'ZOOM_CLIENT_SECRET', 'ZOOM_USER_ID']) process.env[key] = 'fixture';
  const { verifyPayment } = await import('../controllers/payment.controller.js');
  const { razorpayInstance } = await import('../services/payment.service.js');
  const row = new Appointment({ ...clinic, patient: 'b'.repeat(24), doctor: 'c'.repeat(24), demoPayment: undefined, mode: 'Online' });
  const req = { user: { _id: 'owner', role: 'Patient' }, body: {
    paymentId: 'd'.repeat(24), razorpay_order_id: 'order1', razorpay_payment_id: 'pay1',
    razorpay_signature: crypto.createHmac('sha256', 'fixture').update('order1|pay1').digest('hex'),
  } };
  const res = { status(code) { this.code = code; return this; }, set() { return this; }, json(body) { this.body = body; } };
  let captured = false;
  let queued = 0;
  const calls = [];
  t.mock.method(Patient, 'findOne', async filter => ({ _id: filter.user === 'owner' ? row.patient : 'other' }));
  t.mock.method(Payment, 'findOne', async filter => ({
    _id: filter._id, amount: 400, currency: 'INR', appointment: row._id, razorpayOrderId: filter.razorpayOrderId,
  }));
  t.mock.method(Payment, 'updateOne', async () => ({ matchedCount: 1 }));
  t.mock.method(razorpayInstance.payments, 'fetch', async () => ({
    id: 'pay1', order_id: 'order1', amount: 40000, currency: 'INR', status: captured ? 'captured' : 'authorized',
  }));
  t.mock.method(Appointment, 'findOne', async filter => filter.patient === row.patient ? row : null);
  t.mock.method(Appointment, 'updateOne', async () => ({ matchedCount: 1 }));
  t.mock.method(Appointment, 'findOneAndUpdate', async (filter, update) => {
    if (update.$set.confirmationDueAt) {
      if (row.paymentVerified) return null;
      queued++;
    }
    row.set(update.$set);
    return row;
  });
  const previous = axios.defaults.adapter;
  t.after(() => { axios.defaults.adapter = previous; });
  axios.defaults.adapter = async config => {
    if (config.url.endsWith('/oauth/token')) return { data: { access_token: 'test' } };
    calls.push(JSON.parse(config.data));
    return { data: { id: 123456789, join_url: link, start_url: 'private-host-url' } };
  };
  await verifyPayment({ ...req, user: { role: 'Patient', _id: 'other' } }, res);
  assert.equal(res.code, 404);
  await verifyPayment(req, res);
  assert.equal(res.code, 409);
  assert.equal(queued, 0);
  captured = true;
  await verifyPayment(req, res);
  assert.equal(res.code, 200);
  assert.equal(res.body.appointment.meetingLink, link);
  assert.equal(res.body.appointment.startUrl, undefined);
  assert.equal(calls[0].start_time, '2035-01-14T04:00:00.000Z');
  assert.equal(calls[0].duration, 5);
  await verifyPayment(req, res);
  assert.equal(queued, 1);
  assert.equal(calls.length, 1);
});
