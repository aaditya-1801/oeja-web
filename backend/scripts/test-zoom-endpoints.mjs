import dotenv from 'dotenv';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Doctor from '../models/Doctor.js';
import GuestUser from '../models/GuestUser.js';

dotenv.config({ path: '../backend-.env' });

const API_BASE = process.env.API_BASE_URL || 'http://localhost:5000/api';
const TEST_ID = Date.now().toString();

const results = [];
const push = (name, ok, details = '') => results.push({ name, ok, details });

const authHeaders = (token) => ({
  'Content-Type': 'application/json',
  Authorization: `Bearer ${token}`,
});

const request = async (name, path, options = {}) => {
  const url = `${API_BASE}${path}`;
  const response = await fetch(url, options);
  const text = await response.text();
  let body;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { raw: text };
  }
  return { status: response.status, body, name };
};

const isRealZoomUrl = (url) => {
  if (!url || typeof url !== 'string') return false;
  const lowered = url.toLowerCase();
  return lowered.includes('zoom.us') && !lowered.includes('mock-meeting');
};

const buildAvailability = () => [
  { day: 'Monday', isAvailable: true, startTime: '09:00', endTime: '17:00' },
  { day: 'Tuesday', isAvailable: true, startTime: '09:00', endTime: '17:00' },
  { day: 'Wednesday', isAvailable: true, startTime: '09:00', endTime: '17:00' },
  { day: 'Thursday', isAvailable: true, startTime: '09:00', endTime: '17:00' },
  { day: 'Friday', isAvailable: true, startTime: '09:00', endTime: '17:00' },
  { day: 'Saturday', isAvailable: false, startTime: '09:00', endTime: '17:00' },
  { day: 'Sunday', isAvailable: false, startTime: '09:00', endTime: '17:00' },
];

const main = async () => {
  await mongoose.connect(process.env.MONGO_URI);

  const patientEmail = `zoom.patient.${TEST_ID}@example.com`;
  const doctorEmail = `zoom.doctor.${TEST_ID}@example.com`;
  const patientPhone = `93333${TEST_ID.slice(-5)}`;
  const doctorPhone = `94444${TEST_ID.slice(-5)}`;
  const guestPhone = `95555${TEST_ID.slice(-5)}`;

  const registerPatient = await request('register patient', '/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      firstName: 'Zoom',
      lastName: 'Patient',
      email: patientEmail,
      password: 'Pass1234',
      role: 'Patient',
      phone: patientPhone,
      dateOfBirth: '1998-01-12',
      gender: 'Male',
    }),
  });

  if (registerPatient.status !== 201 || !registerPatient.body?.token) {
    throw new Error(`Patient registration failed: ${registerPatient.status} ${JSON.stringify(registerPatient.body)}`);
  }
  const patientToken = registerPatient.body.token;

  const doctorUser = await User.create({
    firstName: 'Zoom',
    lastName: 'Doctor',
    email: doctorEmail,
    password: 'Pass1234',
    phone: doctorPhone,
    role: 'Doctor',
    status: 'Approved',
  });

  const doctor = await Doctor.create({
    user: doctorUser._id,
    specialization: 'General Physician',
    medicalRegistrationNumber: `ZOOM-MRN-${TEST_ID}`,
    qualifications: [{ degree: 'MBBS', institution: 'Test College', yearCompleted: 2016 }],
    experienceYears: 7,
    clinicName: 'Zoom Test Clinic',
    clinicAddress: 'Test Lane 1',
    consultationFee: 500,
    availability: buildAvailability(),
    verificationStatus: 'Approved',
    isVerified: true,
    isOnline: true,
  });

  const loginDoctor = await request('login doctor', '/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: doctorEmail, password: 'Pass1234' }),
  });

  if (loginDoctor.status !== 200 || !loginDoctor.body?.token) {
    throw new Error(`Doctor login failed: ${loginDoctor.status} ${JSON.stringify(loginDoctor.body)}`);
  }
  const doctorToken = loginDoctor.body.token;

  const askInit = await request('askdoc init', '/askdoc/init', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Zoom Guest', phone: guestPhone }),
  });

  if (askInit.status !== 200 || !askInit.body?.guestId) {
    throw new Error(`AskDoc init failed: ${askInit.status} ${JSON.stringify(askInit.body)}`);
  }

  const guest = await GuestUser.findById(askInit.body.guestId);
  const askVerify = await request('askdoc verify otp', '/askdoc/verify-otp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ guestId: askInit.body.guestId, otp: guest?.otp || '' }),
  });

  if (askVerify.status !== 200 || !askVerify.body?.token) {
    throw new Error(`AskDoc verify OTP failed: ${askVerify.status} ${JSON.stringify(askVerify.body)}`);
  }
  const guestToken = askVerify.body.token;

  const askSelect = await request('askdoc select doctor', '/askdoc/select-doctor', {
    method: 'POST',
    headers: authHeaders(guestToken),
    body: JSON.stringify({ doctorId: doctor._id.toString(), symptoms: 'Headache and fever' }),
  });

  const askMeetingUrl = askSelect.body?.appointment?.meetingLink;
  push(
    'AskDoc creates real Zoom URL',
    askSelect.status === 201 && isRealZoomUrl(askMeetingUrl),
    `status=${askSelect.status} url=${askMeetingUrl || 'N/A'}`,
  );

  const date = new Date(Date.now() + 24 * 60 * 60 * 1000);
  date.setHours(0, 0, 0, 0);

  const bookAppointment = await request('book appointment', '/appointments', {
    method: 'POST',
    headers: authHeaders(patientToken),
    body: JSON.stringify({
      doctorId: doctor._id.toString(),
      date: date.toISOString(),
      timeSlot: '11:30',
      testName: 'Consultation',
    }),
  });

  if (bookAppointment.status !== 201 || !bookAppointment.body?._id) {
    throw new Error(`Appointment booking failed: ${bookAppointment.status} ${JSON.stringify(bookAppointment.body)}`);
  }

  const acceptAppointment = await request('doctor accepts appointment', `/appointments/${bookAppointment.body._id}/status`, {
    method: 'PUT',
    headers: authHeaders(doctorToken),
    body: JSON.stringify({ status: 'Accepted' }),
  });

  const acceptedMeetingUrl = acceptAppointment.body?.appointment?.meetingLink;
  push(
    'Appointment acceptance creates real Zoom URL',
    acceptAppointment.status === 200 && isRealZoomUrl(acceptedMeetingUrl),
    `status=${acceptAppointment.status} url=${acceptedMeetingUrl || 'N/A'}`,
  );

  console.log('\n=== Zoom Endpoint Test Results ===');
  for (const result of results) {
    console.log(`${result.ok ? 'PASS' : 'FAIL'} | ${result.name} | ${result.details}`);
  }

  const failed = results.filter((r) => !r.ok).length;
  await mongoose.disconnect();
  process.exit(failed === 0 ? 0 : 1);
};

main().catch(async (error) => {
  console.error('Test run failed:', error.message);
  await mongoose.disconnect();
  process.exit(1);
});
