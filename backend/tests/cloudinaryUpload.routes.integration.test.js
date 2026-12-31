import { registrationProofKey } from '../src/modules/auth/emailVerification.js';
import transporter from '../config/emailConfig.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { Writable } from 'node:stream';
import { createServer } from 'node:http';
import cloudinary from '../config/cloudinary.js';
import User from '../models/User.js';
import Doctor from '../models/Doctor.js';
import Partner from '../models/Partner.js';
import Patient from '../models/Patient.js';
import MedicalRecord from '../models/MedicalRecord.js';
import AuditLog from '../models/AuditLog.js';
import authRoutes from '../routes/auth.routes.js';
import uploadRoutes from '../routes/upload.routes.js';
import medicalRecordRoutes from '../routes/medicalRecord.routes.js';
import { signAccess } from '../src/modules/auth/crypto.js';

const startServer = async (app) => {
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))),
  };
};

const pdf = Buffer.from('%PDF-1.7 registration document');
const formWithFile = (field, filename) => {
  const form = new FormData();
  form.append(field, new Blob([pdf], { type: 'application/pdf' }), filename);
  return form;
};

const appendFields = (form, fields) => {
  for (const [key, value] of Object.entries(fields)) form.append(key, String(value));
};

test('authenticated upload and Doctor/Partner registration routes keep their upload contracts', async (t) => {
  t.mock.method(transporter, 'sendMail', async () => {});
  const original = {
    jwtSecret: process.env.JWT_SECRET,
    accessSecret: process.env.JWT_ACCESS_SECRET,
    refreshSecret: process.env.JWT_REFRESH_SECRET,
    findById: User.findById,
    userFindOne: User.findOne,
    userCreate: User.create,
    doctorFindOne: Doctor.findOne,
    doctorCreate: Doctor.create,
    partnerCreate: Partner.create,
    patientFindOne: Patient.findOne,
    medicalRecordCreate: MedicalRecord.create,
    auditCreate: AuditLog.create,
    uploadStream: cloudinary.uploader.upload_stream,
    destroy: cloudinary.uploader.destroy,
  };
  process.env.JWT_SECRET = 'cloudinary-upload-integration-test-secret';
  process.env.JWT_ACCESS_SECRET = 'cloudinary-upload-integration-access-secret';
  process.env.JWT_REFRESH_SECRET = 'cloudinary-upload-integration-refresh-secret';

  const cloudinaryCalls = [];
  const cleanedCloudinaryIds = [];
  const savedDoctors = [];
  const savedPartners = [];
  const users = new Map();
  User.findById = (id) => ({ select: async () => users.get(String(id)) });
  User.findOne = async () => null;
  User.create = async (data) => ({ _id: `user-${data.role.toLowerCase()}`, ...data, status: 'Approved' });
  Doctor.findOne = async () => null;
  Doctor.create = async (data) => {
    savedDoctors.push(data);
    return { _id: 'doctor-profile', ...data };
  };
  Partner.create = async (data) => {
    savedPartners.push(data);
    return { _id: 'partner-profile', ...data };
  };
  Patient.findOne = async () => ({ _id: 'patient-profile' });
  MedicalRecord.create = async (data) => ({ _id: 'medical-record', ...data });
  AuditLog.create = async (data) => data;
  cloudinary.uploader.upload_stream = (options, callback) => {
    const chunks = [];
    cloudinaryCalls.push(options);
    return new Writable({
      write(chunk, _encoding, done) {
        chunks.push(Buffer.from(chunk));
        done();
      },
      final(done) {
        const bytes = Buffer.concat(chunks);
        const extension = options.resource_type === 'raw' ? '' : '.png';
        setImmediate(() => callback(null, {
          secure_url: `https://res.cloudinary.com/test/${options.folder}/${options.public_id}${extension}`,
          bytes: bytes.length,
          public_id: options.public_id,
        }));
        done();
      },
    });
  };
  cloudinary.uploader.destroy = (publicId, _options, callback) => {
    cleanedCloudinaryIds.push(publicId);
    callback?.(null, { result: 'ok' });
  };

  t.after(() => {
    User.findById = original.findById;
    User.findOne = original.userFindOne;
    User.create = original.userCreate;
    Doctor.findOne = original.doctorFindOne;
    Doctor.create = original.doctorCreate;
    Partner.create = original.partnerCreate;
    Patient.findOne = original.patientFindOne;
    MedicalRecord.create = original.medicalRecordCreate;
    AuditLog.create = original.auditCreate;
    cloudinary.uploader.upload_stream = original.uploadStream;
    cloudinary.uploader.destroy = original.destroy;
    if (original.jwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = original.jwtSecret;
    if (original.accessSecret === undefined) delete process.env.JWT_ACCESS_SECRET;
    else process.env.JWT_ACCESS_SECRET = original.accessSecret;
    if (original.refreshSecret === undefined) delete process.env.JWT_REFRESH_SECRET;
    else process.env.JWT_REFRESH_SECRET = original.refreshSecret;
  });

  const app = express();
  const doctorToken = 'a'.repeat(64);
  const partnerToken = 'b'.repeat(64);
  const proofs = new Map([
    [registrationProofKey(doctorToken), JSON.stringify({ kind: 'doctor', email: 'riya.doctor@example.com' })],
    [registrationProofKey(partnerToken), JSON.stringify({ kind: 'partner', email: 'partner@example.com' })],
  ]);
  app.locals.authRedis = { status: 'ready', get: async key => proofs.get(key) ?? null };
  app.use('/api/auth', authRoutes);
  app.use('/api/upload', uploadRoutes);
  app.use('/api/medical-records', medicalRecordRoutes);
  const server = await startServer(app);
  t.after(() => server.close());

  const unauthed = await fetch(`${server.url}/api/upload`, {
    method: 'POST',
    body: formWithFile('file', 'general-report.pdf'),
  });
  assert.equal(unauthed.status, 401);
  assert.equal(cloudinaryCalls.length, 0, 'authorization must run before Cloudinary upload');

  const userId = '507f1f77bcf86cd799439101';
  users.set(userId, { _id: userId, role: 'Volunteer', status: 'Approved', isActive: true });
  const token = signAccess({ _id: userId, role: 'Volunteer' }, true);
  const uploaded = await fetch(`${server.url}/api/upload`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: formWithFile('file', 'general-report.pdf'),
  });
  assert.equal(uploaded.status, 200);
  const uploadBody = await uploaded.json();
  assert.match(uploadBody.url, /^https:\/\/res\.cloudinary\.com\//);
  assert.equal(cloudinaryCalls.length, 1);

  const volunteerRecordUpload = await fetch(`${server.url}/api/medical-records/upload`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: formWithFile('file', 'volunteer-record.pdf'),
  });
  assert.equal(volunteerRecordUpload.status, 404);
  assert.equal(cloudinaryCalls.length, 1, 'medical record role authorization must run before storage');

  const patientId = '507f1f77bcf86cd799439102';
  users.set(patientId, { _id: patientId, role: 'Patient', status: 'Approved', isActive: true });
  const patientToken = jwt.sign({ id: patientId }, process.env.JWT_SECRET);
  const medicalRecordUpload = await fetch(`${server.url}/api/medical-records/upload`, {
    method: 'POST',
    headers: { authorization: `Bearer ${patientToken}` },
    body: formWithFile('file', 'patient-record.pdf'),
  });
  assert.equal(medicalRecordUpload.status, 404);
  assert.equal(cloudinaryCalls.length, 1, 'The retired medical-record upload must not reach storage');

  const invalidDoctorForm = new FormData();
  const unverifiedRegistration = await fetch(`${server.url}/api/auth/register-doctor`, {
    method: 'POST', body: formWithFile('medicalLicense', 'unverified.pdf'),
  });
  assert.equal(unverifiedRegistration.status, 403);
  assert.equal(cloudinaryCalls.length, 1, 'verification must run before document upload');
  invalidDoctorForm.append('email', 'riya.doctor@example.com');
  invalidDoctorForm.append('medicalLicense', new Blob([pdf], { type: 'application/pdf' }), 'medical-license.pdf');
  invalidDoctorForm.append('degreeCertificate', new Blob([pdf], { type: 'application/pdf' }), 'degree.pdf');
  invalidDoctorForm.append('governmentIdProof', new Blob([pdf], { type: 'application/pdf' }), 'government-id.pdf');
  const invalidDoctorResponse = await fetch(`${server.url}/api/auth/register-doctor`, { method: 'POST', headers: { 'X-Registration-Verification': doctorToken }, body: invalidDoctorForm });
  assert.equal(invalidDoctorResponse.status, 400);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(cleanedCloudinaryIds.length, 3, 'registration validation failures must delete uploaded documents');

  const doctorForm = new FormData();
  appendFields(doctorForm, {
    firstName: 'Riya', lastName: 'Shah', email: 'riya.doctor@example.com', password: 'Password123', phone: '9876543210',
    specialization: 'Cardiology', medicalRegistrationNumber: 'MED-1234',
    qualifications: JSON.stringify([{ degree: 'MBBS', institution: 'Medical College', yearCompleted: 2015 }]),
    experienceYears: 8, clinicName: 'Heart Clinic', clinicAddress: '12 Main Road', consultationFee: 500,
    availability: JSON.stringify([{ day: 'Monday', isAvailable: true, startTime: '09:00', endTime: '17:00' }]),
  });
  doctorForm.append('medicalLicense', new Blob([pdf], { type: 'application/pdf' }), 'medical-license.pdf');
  doctorForm.append('degreeCertificate', new Blob([pdf], { type: 'application/pdf' }), 'degree.pdf');
  doctorForm.append('governmentIdProof', new Blob([pdf], { type: 'application/pdf' }), 'government-id.pdf');
  const doctorResponse = await fetch(`${server.url}/api/auth/register-doctor`, { method: 'POST', headers: { 'X-Registration-Verification': doctorToken }, body: doctorForm });
  assert.equal(doctorResponse.status, 201, await doctorResponse.text());
  assert.equal(savedDoctors.length, 1);
  for (const document of Object.values(savedDoctors[0].registrationDocuments)) {
    // Identity documents are private: only an object identifier is stored, never a public delivery URL.
    assert.equal(document.deliveryType, 'authenticated');
    assert.equal(document.resourceType, 'raw');
    assert.match(document.publicId, /^[0-9a-f-]{36}\.pdf$/i);
    assert.equal(document.url, undefined);
  }

  const partnerForm = new FormData();
  appendFields(partnerForm, {
    contactFullName: 'Partner Person', contactEmail: 'partner@example.com', password: 'Password123', contactPhone: '9876543211',
    contactRole: 'Owner', orgName: 'Partner Clinic', partnerType: 'Clinic', registrationNumber: 'REG-101',
    address: '14 Main Road', city: 'Pune', state: 'Maharashtra', pincode: '411001',
  });
  partnerForm.append('governmentIdProof', new Blob([pdf], { type: 'application/pdf' }), 'partner-id.pdf');
  partnerForm.append('medicalRegistrationCert', new Blob([pdf], { type: 'application/pdf' }), 'partner-registration.pdf');
  const partnerResponse = await fetch(`${server.url}/api/auth/register-partner`, { method: 'POST', headers: { 'X-Registration-Verification': partnerToken }, body: partnerForm });
  assert.equal(partnerResponse.status, 201, await partnerResponse.text());
  assert.equal(savedPartners.length, 1);
  for (const document of [savedPartners[0].registrationDocuments.governmentIdProof, savedPartners[0].registrationDocuments.medicalRegistrationCert]) {
    assert.equal(document.deliveryType, 'authenticated');
    assert.equal(document.url, undefined);
  }

  assert.equal(cloudinaryCalls.length, 9);
  assert.ok(cloudinaryCalls.every((options) => /^[0-9a-f-]{36}(\.pdf)?$/i.test(options.public_id)));
  const registrationCalls = cloudinaryCalls.filter((options) => options.folder === 'OejaSwasthSetu_Verification');
  assert.ok(registrationCalls.length >= 5);
  assert.ok(registrationCalls.every((options) => options.type === 'authenticated'), 'identity documents are always private');
  assert.ok(cloudinaryCalls.filter((options) => options.folder !== 'OejaSwasthSetu_Verification').every((options) => options.type === undefined),
    'the general record uploader keeps its existing delivery');
  assert.ok(cloudinaryCalls.every((options) => options.overwrite === false && options.use_filename === false));
});
