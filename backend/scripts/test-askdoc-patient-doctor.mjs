import dotenv from 'dotenv';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Doctor from '../models/Doctor.js';
import Patient from '../models/Patient.js';
import GuestUser from '../models/GuestUser.js';
import Appointment from '../models/Appointment.js';

dotenv.config();

const API_BASE = process.env.API_BASE_URL || 'http://localhost:5000/api';
const TEST_ID = Date.now().toString();

const results = [];

const pushResult = (name, ok, status, details = '') => {
  results.push({ name, ok, status, details });
};

const authHeaders = (token) => ({
  'Content-Type': 'application/json',
  Authorization: `Bearer ${token}`,
});

const request = async (name, path, options = {}, expectedStatuses = [200]) => {
  const url = `${API_BASE}${path}`;
  try {
    const response = await fetch(url, options);
    const text = await response.text();
    let body = null;

    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = { raw: text };
    }

    const ok = expectedStatuses.includes(response.status);
    pushResult(name, ok, response.status, ok ? 'OK' : JSON.stringify(body));
    return { ok, status: response.status, body };
  } catch (error) {
    pushResult(name, false, 0, error.message);
    return { ok: false, status: 0, body: null };
  }
};

const buildAvailability = () => [
  { day: 'Monday', isAvailable: true, startTime: '09:00', endTime: '12:00' },
  { day: 'Tuesday', isAvailable: true, startTime: '10:00', endTime: '14:00' },
  { day: 'Wednesday', isAvailable: false, startTime: '09:00', endTime: '17:00' },
  { day: 'Thursday', isAvailable: false, startTime: '09:00', endTime: '17:00' },
  { day: 'Friday', isAvailable: false, startTime: '09:00', endTime: '17:00' },
  { day: 'Saturday', isAvailable: false, startTime: '09:00', endTime: '17:00' },
  { day: 'Sunday', isAvailable: false, startTime: '09:00', endTime: '17:00' },
];

const printSummary = () => {
  console.log('\n=== Endpoint Test Summary ===');
  for (const item of results) {
    const marker = item.ok ? 'PASS' : 'FAIL';
    console.log(`${marker} | ${item.name} | status=${item.status}${item.details ? ` | ${item.details}` : ''}`);
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\nTotal: ${results.length} | Passed: ${results.length - failed.length} | Failed: ${failed.length}`);
};

const run = async () => {
  await mongoose.connect(process.env.MONGO_URI);

  const patientEmail = `patient.${TEST_ID}@example.com`;
  const doctorEmail = `doctor.${TEST_ID}@example.com`;
  const patientPhone = `90000${TEST_ID.slice(-5)}`;
  const doctorPhone = `91111${TEST_ID.slice(-5)}`;
  const guestPhone = `92222${TEST_ID.slice(-5)}`;

  let patientToken = '';
  let doctorToken = '';
  let guestToken = '';
  let guestId = '';
  let doctorId = '';
  let patientProfileId = '';

  // 1) Register a patient through API (creates both User + Patient documents)
  const registerPatient = await request(
    'POST /auth/register (Patient setup)',
    '/auth/register',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        firstName: 'Test',
        lastName: 'Patient',
        email: patientEmail,
        password: 'Pass1234',
        role: 'Patient',
        phone: patientPhone,
        dateOfBirth: '1998-01-12',
        gender: 'Male',
      }),
    },
    [201],
  );

  if (registerPatient.ok) {
    patientToken = registerPatient.body?.token || '';
  }

  // 2) Seed a verified doctor directly (avoids multipart file upload dependency)
  const doctorUser = await User.create({
    firstName: 'Test',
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
    medicalRegistrationNumber: `MRN-${TEST_ID}`,
    qualifications: [{ degree: 'MBBS', institution: 'Test Medical College', yearCompleted: 2015 }],
    experienceYears: 8,
    clinicName: 'Test Care Clinic',
    clinicAddress: 'Main Street 1, Test City',
    consultationFee: 500,
    availability: buildAvailability(),
    verificationStatus: 'Approved',
    isVerified: true,
    isOnline: true,
  });

  doctorId = doctor._id.toString();

  // 3) Login doctor through API to get token for protected doctor routes
  const loginDoctor = await request(
    'POST /auth/login (Doctor setup)',
    '/auth/login',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: doctorEmail, password: 'Pass1234' }),
    },
    [200],
  );

  if (loginDoctor.ok) {
    doctorToken = loginDoctor.body?.token || '';
  }

  // 4) Get patient profile id for doctor-facing endpoint and seed a doctor-patient appointment
  const patientProfile = await Patient.findOne({ user: registerPatient.body?._id || null });
  if (patientProfile) {
    patientProfileId = patientProfile._id.toString();
    await Appointment.create({
      patient: patientProfile._id,
      doctor: doctor._id,
      date: new Date(),
      timeSlot: '10:00',
      symptoms: 'Recurring headache',
      status: 'Scheduled',
    });
  }

  // --- AskDoc endpoints ---
  const initAskdoc = await request(
    'POST /askdoc/init',
    '/askdoc/init',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Guest Tester', phone: guestPhone }),
    },
    [200],
  );

  if (initAskdoc.ok) {
    guestId = initAskdoc.body?.guestId || '';
  }

  const guestDoc = guestId ? await GuestUser.findById(guestId) : null;
  const otp = guestDoc?.otp || '';

  const verifyOtp = await request(
    'POST /askdoc/verify-otp',
    '/askdoc/verify-otp',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guestId, otp }),
    },
    [200],
  );

  if (verifyOtp.ok) {
    guestToken = verifyOtp.body?.token || '';
  }

  await request(
    'POST /askdoc/resend-otp',
    '/askdoc/resend-otp',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guestId }),
    },
    [200],
  );

  await request(
    'GET /askdoc/doctors/available',
    '/askdoc/doctors/available',
    {
      method: 'GET',
      headers: authHeaders(guestToken),
    },
    [200],
  );

  await request(
    'POST /askdoc/select-doctor',
    '/askdoc/select-doctor',
    {
      method: 'POST',
      headers: authHeaders(guestToken),
      body: JSON.stringify({ doctorId, symptoms: 'Sore throat and fever' }),
    },
    [201],
  );

  // --- Patient endpoints ---
  await request(
    'GET /patients/profile',
    '/patients/profile',
    {
      method: 'GET',
      headers: authHeaders(patientToken),
    },
    [200],
  );

  await request(
    'PUT /patients/profile',
    '/patients/profile',
    {
      method: 'PUT',
      headers: authHeaders(patientToken),
      body: JSON.stringify({
        medicalHistory: 'Mild asthma',
        bloodGroup: 'O+',
        phone: patientPhone,
        gender: 'Male',
      }),
    },
    [200],
  );

  await request(
    'GET /patients/:id (Doctor access)',
    `/patients/${patientProfileId}`,
    {
      method: 'GET',
      headers: authHeaders(doctorToken),
    },
    [200],
  );

  // --- Doctor endpoints ---
  await request(
    'GET /doctors/my-patients',
    '/doctors/my-patients',
    {
      method: 'GET',
      headers: authHeaders(doctorToken),
    },
    [200],
  );

  await request(
    'GET /doctors/profile',
    '/doctors/profile',
    {
      method: 'GET',
      headers: authHeaders(doctorToken),
    },
    [200],
  );

  await request(
    'PUT /doctors/profile',
    '/doctors/profile',
    {
      method: 'PUT',
      headers: authHeaders(doctorToken),
      body: JSON.stringify({
        specialization: 'General Medicine',
        consultationFee: 700,
        hospital: 'City General Hospital',
        designation: 'Consultant Physician',
        bio: 'Endpoint test profile update',
      }),
    },
    [200],
  );

  await request(
    'GET /doctors/schedule',
    '/doctors/schedule',
    {
      method: 'GET',
      headers: authHeaders(doctorToken),
    },
    [200],
  );

  await request(
    'PUT /doctors/schedule',
    '/doctors/schedule',
    {
      method: 'PUT',
      headers: authHeaders(doctorToken),
      body: JSON.stringify({
        slotDuration: 20,
        availability: buildAvailability(),
      }),
    },
    [200],
  );

  await request(
    'GET /doctors',
    '/doctors',
    {
      method: 'GET',
      headers: authHeaders(doctorToken),
    },
    [200],
  );

  await request(
    'PUT /doctors/online-status',
    '/doctors/online-status',
    {
      method: 'PUT',
      headers: authHeaders(doctorToken),
      body: JSON.stringify({ isOnline: false }),
    },
    [200],
  );

  printSummary();

  const failed = results.filter((r) => !r.ok).length;
  await mongoose.disconnect();
  process.exit(failed > 0 ? 1 : 0);
};

run().catch(async (error) => {
  console.error('Fatal test runner error:', error);
  printSummary();
  await mongoose.disconnect();
  process.exit(1);
});
