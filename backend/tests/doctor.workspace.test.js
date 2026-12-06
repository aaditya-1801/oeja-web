import test from 'node:test';
import assert from 'node:assert/strict';
import Doctor from '../models/Doctor.js';
import Patient from '../models/Patient.js';
import Appointment from '../models/Appointment.js';
import MedicalRecordAccess from '../models/MedicalRecordAccess.js';
import Notification from '../models/Notification.js';
import AuditLog from '../models/AuditLog.js';
import Prescription from '../models/Prescription.js';
import { requestAccess } from '../controllers/medicalRecord.controller.js';
import { markAsRead } from '../controllers/notification.controller.js';
import { createPrescription } from '../controllers/prescription.controller.js';

const responseMock = () => ({ statusCode: 200, body: null, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } });

async function withStubs(stubs, fn) {
  const originals = stubs.map(([model, key]) => [model, key, model[key]]);
  try {
    for (const [model, key, value] of stubs) model[key] = value;
    await fn();
  } finally {
    for (const [model, key, value] of originals) model[key] = value;
  }
}

const doctorUser = { _id: 'doctor-user-1', firstName: 'Test', lastName: 'Doctor' };

test('record access can be requested for a patient whose appointment was accepted', async () => {
  let appointmentQuery;
  let created;
  await withStubs([
    [Doctor, 'findOne', async () => ({ _id: 'doctor-1' })],
    [Patient, 'findById', async () => ({ _id: 'patient-1', user: 'patient-user-1' })],
    [Appointment, 'findOne', async (q) => { appointmentQuery = q; return q.status.$in.includes('Accepted') ? { _id: 'apt-1' } : null; }],
    [MedicalRecordAccess, 'findOne', async () => null],
    [MedicalRecordAccess, 'create', async (doc) => { created = doc; return { _id: 'req-1', ...doc }; }],
    [Notification, 'create', async () => ({})],
    [AuditLog, 'create', async () => ({})],
  ], async () => {
    const res = responseMock();
    await requestAccess({ user: doctorUser, body: { patientId: 'patient-1' } }, res);
    assert.equal(res.statusCode, 201);
    assert.deepEqual(appointmentQuery.status.$in.sort(), ['Accepted', 'Completed', 'Scheduled']);
    assert.equal(created.status, 'Pending');
  });
});

test('record access is refused without an eligible appointment', async () => {
  await withStubs([
    [Doctor, 'findOne', async () => ({ _id: 'doctor-1' })],
    [Patient, 'findById', async () => ({ _id: 'patient-1', user: 'patient-user-1' })],
    [Appointment, 'findOne', async () => null],
  ], async () => {
    const res = responseMock();
    await requestAccess({ user: doctorUser, body: { patientId: 'patient-1' } }, res);
    assert.equal(res.statusCode, 403);
  });
});

test('a user can only mark their own notification as read', async () => {
  let query;
  await withStubs([[Notification, 'findOne', async (q) => { query = q; return null; }]], async () => {
    const res = responseMock();
    await markAsRead({ user: { _id: 'user-2' }, params: { id: 'note-1' } }, res);
    assert.deepEqual(query, { _id: 'note-1', recipient: 'user-2' });
    assert.equal(res.statusCode, 404);
  });
});

test('prescriptions cannot be written for a rejected appointment', async () => {
  let createdPrescription = false;
  await withStubs([
    [Appointment, 'findById', async () => ({ _id: 'apt-1', doctor: 'doctor-1', status: 'Rejected' })],
    [Doctor, 'findOne', () => ({ populate: async () => ({ _id: 'doctor-1', user: doctorUser }) })],
    [Prescription, 'create', async () => { createdPrescription = true; return {}; }],
  ], async () => {
    const res = responseMock();
    await createPrescription({ user: doctorUser, body: { appointmentId: 'apt-1', diagnosis: 'Test', medicines: [] } }, res);
    assert.equal(res.statusCode, 400);
    assert.equal(createdPrescription, false);
  });
});
