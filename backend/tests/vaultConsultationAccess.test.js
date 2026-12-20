import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import axios from 'axios';
import Doctor from '../models/Doctor.js';
import Patient from '../models/Patient.js';
import PatientFamilyAccess from '../models/PatientFamilyAccess.js';
import MedicalRecord from '../models/MedicalRecord.js';
import AccessGrant from '../models/AccessGrant.js';
import Appointment from '../models/Appointment.js';
import Prescription from '../models/Prescription.js';
import AuditLog from '../models/AuditLog.js';
import { getPatientRecords, previewMedicalRecord } from '../controllers/medicalRecord.controller.js';
import { createVaultAccessRequest, getDoctorMedicalHistory, previewDoctorMedicalRecord } from '../controllers/vaultAccess.controller.js';

const objectId = () => new mongoose.Types.ObjectId();
const response = () => ({ statusCode: 200, headers: {}, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; }, send(body) { this.body = body; return this; }, setHeader(key, val) { this.headers[key] = val; } });
const pdf = Buffer.from('%PDF-1.4 synthetic record');

test('patient can select only explicitly authorized family records and cannot preview another record', async (t) => {
  const self = objectId(), shared = objectId(), stranger = objectId(), uid = objectId(), recordId = objectId();
  let allowed = true;
  const patientQuery = { _id: self, select() { return this; }, lean: async () => ({ _id: self }) };
  t.mock.method(Patient, 'findOne', () => patientQuery);
  t.mock.method(PatientFamilyAccess, 'find', (query) => {
    assert.equal(query.familyUser, uid); assert.equal(query.canView, true); assert.equal(query.revokedAt, null);
    return { select: () => ({ lean: async () => allowed ? [{ patient: shared }] : [] }) };
  });
  const recordList = t.mock.method(MedicalRecord, 'find', (query) => {
    assert.equal(query.patient, String(shared));
    return { populate: () => ({ sort: async () => [{ _id: recordId, patient: shared }] }) };
  });
  const patientReq = (patientId) => ({ user: { _id: uid, role: 'Patient' }, params: { patientId: String(patientId) } });
  const ownShared = response(); await getPatientRecords(patientReq(shared), ownShared);
  assert.equal(ownShared.statusCode, 200); assert.equal(ownShared.body[0].patient, shared);
  const unrelated = response(); await getPatientRecords(patientReq(stranger), unrelated);
  assert.equal(unrelated.statusCode, 403); assert.equal(recordList.mock.callCount(), 1);
  const recordFind = t.mock.method(MedicalRecord, 'findOne', async (query) => {
    assert.equal(query.patient, String(shared)); assert.equal(query._id, String(recordId));
    return { fileUrl: 'https://res.cloudinary.com/test/raw/upload/file', originalFilename: 'family.pdf' };
  });
  t.mock.method(axios, 'get', async () => ({ data: pdf }));
  const previewReq = { user: { _id: uid, role: 'Patient' }, params: { id: String(recordId) }, query: { patientId: String(shared) } };
  const preview = response(); await previewMedicalRecord(previewReq, preview);
  assert.equal(preview.statusCode, 200); assert.deepEqual(preview.body, pdf);
  allowed = false;
  const revoked = response(); await previewMedicalRecord(previewReq, revoked);
  assert.equal(revoked.statusCode, 403); assert.equal(recordFind.mock.callCount(), 1);
});

test('doctor medical history and preview use the exact approved patient and approved categories', async (t) => {
  const doctor = objectId(), patient = objectId(), patientUser = objectId(), family = objectId(), recordId = objectId(), uid = objectId();
  let active = true;
  t.mock.method(Doctor, 'findOne', async () => ({ _id: doctor }));
  t.mock.method(AccessGrant, 'findOne', async (query) => {
    assert.equal(query.doctor, doctor); assert.equal(query.status, 'active'); assert.equal(query.revokedAt, null);
    return active && query.patient === String(patient) ? { _id: objectId(), scope: ['Prescription', 'Report'] } : null;
  });
  const records = t.mock.method(MedicalRecord, 'find', (query) => {
    assert.equal(query.patient, String(patient)); assert.deepEqual(query.$or[0].type.$in, ['Prescription', 'Report']);
    assert.deepEqual(query.$or[1].recordType.$in, ['Prescription', 'Uploaded Document', 'Visit Note']);
    return { select: () => ({ sort: () => ({ lean: async () => [{ _id: recordId, fileUrl: 'https://res.cloudinary.com/test/raw/upload/file', title: 'Report' }] }) }) };
  });
  t.mock.method(Patient, 'findById', (id) => {
    assert.equal(id, String(patient));
    return { select: () => ({ lean: async () => ({ user: patientUser }) }) };
  });
  t.mock.method(Prescription, 'find', (query) => {
    assert.deepEqual(query.patient.$in, [String(patient), patientUser]);
    return { select: () => ({ sort: () => ({ lean: async () => [{ diagnosis: 'Synthetic' }] }) }) };
  });
  t.mock.method(AuditLog, 'create', async () => ({}));
  const request = (target = patient) => ({ user: { _id: uid, role: 'Doctor' }, params: { patientId: String(target), recordId: String(recordId) }, query: {}, get: () => '' });
  const ok = response(); await getDoctorMedicalHistory(request(), ok);
  assert.equal(ok.statusCode, 200); assert.equal(ok.body.records[0].hasDocument, true); assert.equal('fileUrl' in ok.body.records[0], false);
  assert.equal(ok.body.prescriptions.length, 1);
  const denied = response(); await getDoctorMedicalHistory(request(family), denied);
  assert.equal(denied.statusCode, 403); assert.equal(records.mock.callCount(), 1);
  const record = t.mock.method(MedicalRecord, 'findOne', (query) => {
    assert.equal(query.patient, String(patient)); assert.equal(query._id, String(recordId));
    return { lean: async () => ({ fileUrl: 'https://res.cloudinary.com/test/raw/upload/file', title: 'Report' }) };
  });
  t.mock.method(axios, 'get', async () => ({ data: pdf }));
  const preview = response(); await previewDoctorMedicalRecord(request(), preview);
  assert.equal(preview.statusCode, 200); assert.deepEqual(preview.body, pdf);
  active = false;
  const revoked = response(); await previewDoctorMedicalRecord(request(), revoked);
  assert.equal(revoked.statusCode, 403); assert.equal(record.mock.callCount(), 1);
});

test('unrelated doctor cannot request Vault access without an eligible consultation', async (t) => {
  const doctor = objectId(), patient = objectId();
  t.mock.method(Doctor, 'findOne', async () => ({ _id: doctor }));
  t.mock.method(Patient, 'findById', async () => ({ _id: patient, user: objectId() }));
  t.mock.method(Appointment, 'exists', async (query) => {
    assert.equal(query.doctor, doctor); assert.equal(query.patient, patient);
    assert.deepEqual(query.status.$in, ['Scheduled', 'Accepted', 'Completed']);
    return null;
  });
  const create = t.mock.method(AccessGrant, 'create', async () => { throw Error('Unexpected grant'); });
  const res = response(); await createVaultAccessRequest({ user: { _id: objectId(), role: 'Doctor' }, body: { patientId: String(patient), scope: ['Prescription'], days: 7 } }, res);
  assert.equal(res.statusCode, 403); assert.equal(create.mock.callCount(), 0);
});
