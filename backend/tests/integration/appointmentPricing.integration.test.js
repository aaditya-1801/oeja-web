import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import mongoose from 'mongoose';
import { signAccess } from '../../src/modules/auth/crypto.js';
import axios from 'axios';
import transporter from '../../config/emailConfig.js';
import User from '../../models/User.js';
import Doctor from '../../models/Doctor.js';
import Patient from '../../models/Patient.js';
import { deliverNextConfirmation } from '../../services/appointmentConfirmation.service.js';
import { checkNextMeeting } from '../../services/zoomLimit.service.js';
import Notification from '../../models/Notification.js';
import Appointment from '../../models/Appointment.js';
import doctorRoutes from '../../routes/doctor.routes.js';
import appointmentRoutes from '../../routes/appointment.routes.js';
import { bookingDates, weekdayOf } from '../../utils/appointmentSlots.js';

test('scheduled appointment pricing persists the selected duration and total', { timeout: 15_000 }, async (t) => {
  const uri = process.env.MONGO_REKHA_TEST_URI;
  assert.match(uri || '', /oeja_rekha_(it|test)/, 'use a disposable test database');
  await mongoose.connect(uri, { dbName: `oeja_rekha_test_appointment_${process.pid}` });
  t.after(async () => {
    try { await mongoose.connection.dropDatabase(); } finally { await mongoose.disconnect(); }
  });
  process.env.JWT_ACCESS_SECRET ||= 'synthetic-appointment-pricing-secret';
  Object.assign(process.env, { ZOOM_ACCOUNT_ID: 'fixture-account', ZOOM_CLIENT_ID: 'fixture-client',
    ZOOM_CLIENT_SECRET: 'fixture-secret', ZOOM_USER_ID: 'fixture-host@example.test' });
  const emails = [];
  t.mock.method(transporter, 'sendMail', async mail => emails.push(mail));
  let started = false;
  let ends = 0;
  let zoomDuration;
  const previousAdapter = axios.defaults.adapter;
  axios.defaults.adapter = async ({ url, data, method }) => {
    if (url === 'https://zoom.us/oauth/token') return { status: 200, data: { access_token: 'fixture', expires_in: 3600 } };
    if (method === 'get') return { data: { start_url: 'https://zoom.us/s/12345678901', status: started ? 'started' : 'waiting' } };
    if (method === 'put') {
      assert.equal(url, 'https://api.zoom.us/v2/meetings/12345678901/status');
      assert.deepEqual(JSON.parse(data), { action: 'end' });
      ends++;
      if (ends === 1) throw new Error('temporary Zoom outage');
      return { status: 204 };
    }
    zoomDuration = JSON.parse(data).duration;
    return { status: 201, data: { id: 12345678901, join_url: 'https://us01web.zoom.us/j/12345678901' } };
  };
  t.after(() => { axios.defaults.adapter = previousAdapter; });
  const patientAccount = await User.create({ firstName: 'Patient', lastName: 'Synthetic', role: 'Patient',
    status: 'Approved', phone: '+919000008201', email: 'appointment-patient@example.test', password: 'synthetic-use-only-42!' });
  const doctorAccount = await User.create({ firstName: 'Doctor', lastName: 'Synthetic', role: 'Doctor',
    status: 'Approved', phone: '+919000008202', email: 'appointment-doctor@example.test', password: 'synthetic-use-only-42!' });
  await Patient.create({ user: patientAccount._id });
  const date = bookingDates()[1];
  const doctor = await Doctor.create({ user: doctorAccount._id, specialization: 'General Medicine',
    medicalRegistrationNumber: 'FIXTURE-DURATION', clinicName: 'Synthetic Clinic', clinicAddress: 'Sample Address',
    experienceYears: 3, consultationFee: 300.25, slotDuration: 15, verificationStatus: 'Approved', isVerified: true,
    availability: [{ day: weekdayOf(date), startTime: '09:00', endTime: '10:00', isAvailable: true }] });
  await Appointment.createIndexes();

  const app = express();
  app.use(express.json());
  app.use('/doctors', doctorRoutes);
  app.use('/appointments', appointmentRoutes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => server.once('listening', resolve).once('error', reject));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const request = (path, { account = patientAccount, method = 'GET', body } = {}) =>
    fetch(`http://127.0.0.1:${server.address().port}${path}`, {
      method, headers: { Authorization: `Bearer ${signAccess(account, account.role === 'Doctor')}`,
        'Content-Type': 'application/json' },
      body: body && JSON.stringify(body), signal: AbortSignal.timeout(4000),
    });
  const prices = async () => {
    const response = await request(`/doctors/${doctor.id}/availability`);
    assert.equal(response.status, 200);
    return (await response.json()).pricingOptions.map(({ durationMinutes, totalFee }) => [durationMinutes, totalFee]);
  };
  const saveFees = (body) => request('/doctors/profile', { account: doctorAccount, method: 'PUT', body });
  const book = (body) => request('/appointments', { method: 'POST', body: { doctorId: doctor.id, date, timeSlot: '09:00', ...body } });

  assert.deepEqual(await prices(), [[5, 300.25]]);
  assert.equal((await saveFees({ appointmentExtra10Fee: -1 })).status, 400);
  assert.equal((await saveFees({ appointmentExtra5Fee: 150.1, appointmentExtra10Fee: 250 })).status, 200);
  assert.deepEqual(await prices(), [[5, 300.25], [10, 450.35], [15, 550.25]]);
  assert.equal((await book({ durationMinutes: 15 })).status, 400);
  const stale = await book({ durationMinutes: 15, expectedFee: 500 });
  assert.equal(stale.status, 409);
  assert.equal((await stale.json()).code, 'APPOINTMENT_PRICING_CHANGED');
  const matching = { durationMinutes: 15, expectedFee: 550.25 };
  const clinic = await book({ ...matching, demoPayment: { reference: 'demo-clinic-123', method: 'cash' } });
  assert.equal(clinic.status, 201);
  const saved = await clinic.json();
  assert.deepEqual([saved.durationMinutes, saved.baseConsultationFee, saved.additionalConsultationFee, saved.consultationFee],
    [15, 300.25, 250, 550.25]);
  assert.equal(await deliverNextConfirmation(), true);
  assert.match(emails[0].text, /awaiting doctor approval/);
  const approval = await request('/appointments/' + saved._id + '/status', {
    account: doctorAccount, method: 'PUT', body: { status: 'Accepted' },
  });
  assert.equal(approval.status, 200);
  assert.equal(await deliverNextConfirmation(new Date(), true), true);
  assert.match(emails[1].text, /doctor has approved/);
  assert.ok(emails.every(mail => mail.html.includes('Sample Address') && !mail.html.includes('Zoom')));
  assert.equal(await Notification.countDocuments({ relatedId: saved._id, recipient: patientAccount._id, message: /approved/ }), 1);
  emails.length = 0;
  assert.equal((await book({ ...matching, mode: 'Online' })).status, 400);
  assert.equal((await book({ durationMinutes: 10, expectedFee: 450.35, timeSlot: '09:15', mode: 'Online' })).status, 400);
  const online = await book({ durationMinutes: 5, expectedFee: 300.25, timeSlot: '09:15', mode: 'Online',
    demoPayment: { reference: 'demo-online-123', method: 'upi' } });
  assert.equal(online.status, 201);
  const video = await online.json();
  assert.equal(video.status, 'Scheduled');
  assert.equal(await deliverNextConfirmation(), true);
  assert.match(emails[0].html, /awaiting doctor approval/);
  assert.ok(emails[0].html.includes(video.meetingLink));
  const accepted = await request(`/appointments/${video._id}/status`, { account: doctorAccount, method: 'PUT', body: { status: 'Accepted' } });
  assert.equal(accepted.status, 200);
  assert.equal(zoomDuration, 5);
  assert.equal(await deliverNextConfirmation(new Date(), true), true);
  assert.match(emails[1].html, /doctor has approved/);
  assert.equal(emails[1].to.address, patientAccount.email);
  await request('/appointments/' + video._id + '/status', { account: doctorAccount, method: 'PUT', body: { status: 'Accepted' } });
  assert.equal(await deliverNextConfirmation(new Date(), true), false);
  assert.equal(await Notification.countDocuments({ relatedId: video._id, recipient: patientAccount._id, message: /approved/ }), 1);
  const host = () => request('/appointments/' + video._id + '/zoom-host-link', { account: doctorAccount });
  assert.equal((await host()).status, 200);
  const now = Date.now();
  assert.equal(await checkNextMeeting(new Date(now)), true);
  assert.equal((await Appointment.findById(video._id)).zoomEndsAt, undefined);
  started = true;
  const start = now + 3000;
  assert.equal(await checkNextMeeting(new Date(start)), true);
  assert.equal((await host()).status, 200);
  assert.equal(await checkNextMeeting(new Date(start + 299999)), false);
  assert.equal(ends, 0);
  await Promise.all([checkNextMeeting(new Date(start + 300000)), checkNextMeeting(new Date(start + 300000))]);
  assert.equal(ends, 1);
  assert.equal(await checkNextMeeting(new Date(start + 305000)), true);
  assert.equal(ends, 2);
  assert.equal((await Appointment.findById(video._id)).status, 'Completed');
  assert.equal((await host()).status, 409);
  assert.equal((await saveFees({ consultationFee: 0, appointmentExtra5Fee: '', appointmentExtra10Fee: 0 })).status, 200);
  assert.deepEqual(await prices(), [[5, 0], [15, 0]]);
  const schedule = await request('/doctors/schedule', {
    account: doctorAccount, method: 'PUT', body: { slotDuration: 10 },
  });
  assert.equal(schedule.status, 200);
  assert.deepEqual(await prices(), [[5, 0]]);
  assert.equal((await book({ durationMinutes: 15, expectedFee: 0, timeSlot: '09:40' })).status, 409);
  const legacyClient = await book({ timeSlot: '09:40' });
  assert.equal(legacyClient.status, 201);
  assert.equal((await legacyClient.json()).durationMinutes, 5);
  const appointments = await request('/appointments/my-appointments');
  assert.equal(appointments.status, 200);
  assert.deepEqual((await appointments.json()).map(({ durationMinutes, consultationFee }) => [durationMinutes, consultationFee]),
    [[15, 550.25], [5, 300.25], [5, 0]]);
});
