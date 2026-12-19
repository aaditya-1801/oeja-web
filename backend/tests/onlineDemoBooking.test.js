import test from 'node:test';
import assert from 'node:assert/strict';
import axios from 'axios';
import Appointment from '../models/Appointment.js';
import Patient from '../models/Patient.js';
import Doctor from '../models/Doctor.js';
import { bookAppointment, retryAppointmentZoom, getPatientAppointments } from '../controllers/appointment.controller.js';
import { bookAppointmentSchema } from '../validations/appointment.validation.js';
import { bookingDates, weekdayOf } from '../utils/appointmentSlots.js';

test('online demo checkout schedules Zoom for the selected IST slot and can recover without a second payment', async (t) => {
  const date = bookingDates()[1];
  const doctorId = 'b'.repeat(24);
  const patientId = 'a'.repeat(24);
  const input = { doctorId, timeSlot: '09:30', date, mode: 'Online', durationMinutes: 10, expectedFee: 425,
    demoPayment: { method: 'upi', reference: 'demo-payment-12345678' } };
  const { value, error } = bookAppointmentSchema.validate(input);
  assert.ifError(error);
  assert.ifError(bookAppointmentSchema.validate({ ...input, mode: 'Offline' }).error);
  assert.ok(bookAppointmentSchema.validate({ ...input, demoPayment: { ...input.demoPayment, method: 'cash' } }).error);
  const req = { user: { _id: patientId }, body: value };
  const response = () => ({ status(n) { this.code = n; return this; }, set() { return this; }, json(data) { this.body = data; } });
  const rows = [];
  t.mock.method(Patient, 'findOne', async ({ user }) => ({ _id: user }));
  t.mock.method(Doctor, 'findOne', async () => ({
    _id: doctorId, consultationModes: ['Online', 'Offline'], consultationFee: 300, clinicConsultationFee: 500,
    appointmentExtra5Fee: 125, slotDuration: 30,
    availability: [{ day: weekdayOf(date), isAvailable: true, startTime: '09:00', endTime: '17:00' }],
  }));
  t.mock.method(Appointment, 'findOne', async filter => rows.find(row => String(row.patient) === filter.patient &&
    (filter._id ? row.id === filter._id : row.demoPayment.reference === filter['demoPayment.reference'])));
  t.mock.method(Appointment, 'find', () => ({
    select: async () => rows, populate() { return this; }, sort: async () => rows,
  }));
  t.mock.method(Appointment, 'create', async data => {
    const row = new Appointment(data);
    await row.validate();
    rows.push(row);
    return row;
  });
  t.mock.method(Appointment, 'updateOne', async (filter, update) => {
    const row = rows.find(item => item.id === String(filter._id));
    if (update.$set) row.set(update.$set);
    if (update.$unset) row.zoomProvisioningUntil = undefined;
    return { matchedCount: 1 };
  });
  t.mock.method(Appointment, 'findOneAndUpdate', async (filter, update) => {
    const row = rows.find(item => item.id === String(filter._id));
    assert.equal(row.zoomProvisioningUntil.getTime(), filter.zoomProvisioningUntil.getTime());
    row.set(update.$set);
    row.zoomProvisioningUntil = undefined;
    return row;
  });

  const previousAdapter = axios.defaults.adapter;
  const keys = ['ZOOM_ACCOUNT_ID', 'ZOOM_CLIENT_ID', 'ZOOM_CLIENT_SECRET', 'ZOOM_USER_ID'];
  const original = keys.map(key => process.env[key]);
  t.after(() => {
    axios.defaults.adapter = previousAdapter;
    keys.forEach((key, i) => { if (original[i] === undefined) delete process.env[key]; else process.env[key] = original[i]; });
  });
  keys.forEach(key => { process.env[key] = 'fixture'; });
  const calls = [];
  let fail = false;
  const link = 'https://us01web.zoom.us/j/12345678901?pwd=example';
  axios.defaults.adapter = async ({ url, data }) => {
    if (url === 'https://zoom.us/oauth/token') return { status: 200, data: { access_token: 'fixture' } };
    if (fail) throw new Error('simulated failure');
    calls.push(JSON.parse(data));
    return { status: 201, data: { id: 12345678901, join_url: link, start_url: 'host-only' } };
  };
  const stale = response();
  await bookAppointment({ ...req, body: { ...value, expectedFee: 50 } }, stale);
  assert.equal(stale.code, 409);
  assert.equal(rows.length, 0);
  const booked = response();
  await bookAppointment(req, booked);
  assert.equal(booked.code, 201);
  assert.equal(booked.body.status, 'Scheduled');
  assert.equal(booked.body.meetingLink, link);
  assert.equal(booked.body.demoPayment.amount, 425);
  assert.equal(booked.body.startUrl, undefined);
  assert.equal(calls[0].type, 2);
  assert.equal(calls[0].start_time, date + 'T04:00:00.000Z');
  assert.equal(calls[0].duration, 10);
  const appointments = response();
  await getPatientAppointments(req, appointments);
  assert.equal(appointments.body[0].meetingLink, link);
  await bookAppointment(req, response());
  assert.equal(rows.length, 1);
  assert.equal(calls.length, 1);

  delete process.env.ZOOM_USER_ID;
  const pending = response();
  const second = { ...value, timeSlot: '10:00', demoPayment: { reference: 'demo-payment-87654321', method: 'card' } };
  await bookAppointment({ ...req, body: second }, pending);
  assert.equal(pending.code, 201);
  assert.equal(pending.body.meetingLink, '');
  assert.equal(pending.body.demoPayment.amount, 425);
  const retry = { user: req.user, params: { id: rows[1].id } };
  const other = response();
  await retryAppointmentZoom({ ...retry, user: { _id: 'c'.repeat(24) } }, other);
  assert.equal(other.code, 404);
  process.env.ZOOM_USER_ID = 'fixture';
  fail = true;
  const failed = response();
  await retryAppointmentZoom(retry, failed);
  assert.equal(failed.body.meetingLink, '');
  assert.equal(rows[1].zoomProvisioningUntil, undefined);
  fail = false;
  const recovered = response();
  await retryAppointmentZoom(retry, recovered);
  assert.equal(recovered.body.meetingLink, link);
  await retryAppointmentZoom(retry, response());
  assert.equal(calls.length, 2);
  assert.equal(rows.length, 2);
  const clinic = response();
  await bookAppointment({ ...req, body: { ...value, timeSlot: '11:00', mode: 'Offline', expectedFee: 625,
    demoPayment: { method: 'cash', reference: 'demo-cash-87654321' } } }, clinic);
  assert.equal(clinic.code, 201);
  assert.equal(clinic.body.meetingLink, '');
  assert.equal(clinic.body.demoPayment.amount, 625);
  assert.ok(rows[2].confirmationDueAt instanceof Date);
  assert.equal(clinic.body.confirmationDueAt, undefined);
  assert.equal(calls.length, 2);
  rows[0].status = 'Rejected';
  await getPatientAppointments(req, appointments);
  assert.equal(appointments.body[0].meetingLink, '');
});
