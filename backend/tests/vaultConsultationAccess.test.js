import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import axios from 'axios';
import Doctor from '../models/Doctor.js';
import Patient from '../models/Patient.js';
import PatientFamilyAccess from '../models/PatientFamilyAccess.js';
import MedicalRecord from '../models/MedicalRecord.js';
import AccessGrant from '../models/AccessGrant.js';
import MedicalRecordAccess from '../models/MedicalRecordAccess.js';
import Notification from '../models/Notification.js';
import Appointment from '../models/Appointment.js';
import Prescription from '../models/Prescription.js';
import AuditLog from '../models/AuditLog.js';
import { getPatientRecords, previewMedicalRecord } from '../controllers/medicalRecord.controller.js';
import { createVaultAccessRequest, getDoctorMedicalHistory, previewDoctorMedicalRecord, getPatientVaultAccess, respondVaultAccessRequest, downloadDoctorPatientVaultRecord } from '../controllers/vaultAccess.controller.js';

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

test('doctor medical history and preview use the exact patient and selected document IDs', async (t) => {
  const doctor = objectId(), patient = objectId(), patientUser = objectId(), family = objectId(), recordId = objectId(), uid = objectId();
  const prescriptionId = objectId();
  let active = true;
  t.mock.method(Doctor, 'findOne', async () => ({ _id: doctor }));
  t.mock.method(AccessGrant, 'findOne', async (query) => {
    assert.equal(query.doctor, doctor); assert.equal(query.status, 'active'); assert.equal(query.revokedAt, null);
    assert.deepEqual(query.$or, [{ 'recordIds.0': { $exists: true } }, { 'prescriptionIds.0': { $exists: true } }]);
    return active && query.patient === String(patient) ? { _id: objectId(), scope: ['Prescription', 'Report'], recordIds: [recordId], prescriptionIds: [prescriptionId] } : null;
  });
  const records = t.mock.method(MedicalRecord, 'find', (query) => {
    assert.equal(query.patient, String(patient)); assert.deepEqual(query._id.$in, [recordId]); assert.deepEqual(query.$or[0].type.$in, ['Prescription', 'Report']);
    assert.deepEqual(query.$or[1].recordType.$in, ['Prescription', 'Uploaded Document', 'Visit Note']);
    return { select: () => ({ sort: () => ({ lean: async () => [{ _id: recordId, fileUrl: 'https://res.cloudinary.com/test/raw/upload/file', title: 'Report' }] }) }) };
  });
  t.mock.method(Patient, 'findById', (id) => {
    assert.equal(id, String(patient));
    return { select: () => ({ lean: async () => ({ user: patientUser }) }) };
  });
  t.mock.method(Prescription, 'find', (query) => {
    assert.deepEqual(query.patient.$in, [String(patient), patientUser]); assert.deepEqual(query._id.$in, [prescriptionId]);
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
  const unselected = response();
  await previewDoctorMedicalRecord({ ...request(), params: { patientId: String(patient), recordId: String(objectId()) } }, unselected);
  assert.equal(unselected.statusCode, 404); assert.equal(record.mock.callCount(), 1);
  const unselectedLink = response();
  await downloadDoctorPatientVaultRecord({ ...request(), params: { patientId: String(patient), recordId: String(objectId()) } }, unselectedLink);
  assert.equal(unselectedLink.statusCode, 404); assert.equal(record.mock.callCount(), 1);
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


const listQuery = (rows) => ({ populate() { return this; }, select() { return this; }, sort() { return this; }, lean: async () => rows });

test('legacy approvals are visible for safe renewal; active grants include their selected documents', async (t) => {
  const patient = objectId(), user = objectId(), doctor = objectId(), legacyDoctor = objectId(), recordId = objectId();
  t.mock.method(Patient, 'findOne', async () => ({ _id: patient, user }));
  t.mock.method(AccessGrant, 'find', () => listQuery([{ _id: objectId(), doctor: { _id: doctor }, status: 'active', requestedHours: 5, approvedHours: 3, expiresAt: new Date(Date.now() + 3600000), recordIds: [recordId] }]));
  t.mock.method(MedicalRecordAccess, 'find', () => listQuery([{ _id: objectId(), doctor: { _id: legacyDoctor }, status: 'Approved' }]));
  t.mock.method(MedicalRecord, 'find', (query) => { assert.equal(query.patient, patient); return listQuery([{ _id: recordId, title: 'Selected report.pdf', type: 'Report' }]); });
  t.mock.method(Prescription, 'find', () => listQuery([]));
  const res = response();
  await getPatientVaultAccess({ user: { _id: user } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.grants[0].status, 'active');
  assert.deepEqual(res.body.grants[0].recordIds, [recordId]);
  assert.equal(res.body.requests[0].previouslyApproved, true);
  assert.equal(res.body.records[0].title, 'Selected report.pdf');
});

test('approval requires explicit own record IDs, respects scope and calculates expiry in hours', async (t) => {
  const patient = objectId(), user = objectId(), requestId = objectId(), record = objectId(), other = objectId(), lab = objectId(), prescription = objectId();
  const doctor = { _id: objectId(), user: { _id: objectId() } };
  t.mock.method(Patient, 'findOne', async () => ({ _id: patient, user }));
  t.mock.method(AccessGrant, 'findOne', (filter) => {
    assert.equal(filter.patient, patient);
    return { populate: async () => ({ _id: requestId, doctor, scope: ['Report', 'Prescription'], requestedHours: 5 }) };
  });
  t.mock.method(AccessGrant, 'exists', async () => null);
  t.mock.method(MedicalRecord, 'find', (query) => { assert.equal(query.patient, patient); return listQuery([{ _id: record, type: 'Report' }, { _id: lab, type: 'Lab' }]); });
  t.mock.method(Prescription, 'find', () => listQuery([{ _id: prescription, diagnosis: 'Clinical note' }]));
  let saved;
  const update = t.mock.method(AccessGrant, 'findOneAndUpdate', async (filter, change) => { saved = change.$set; return { _id: requestId, ...saved }; });
  t.mock.method(Notification, 'create', async () => ({}));
  t.mock.method(AuditLog, 'create', async () => ({}));
  const req = (body) => ({ params: { id: String(requestId) }, user: { _id: user, role: 'Patient' }, body: { decision: 'approve', ...body } });
  for (const body of [{ hours: 3 }, { hours: 6, recordIds: [String(record)] }, { hours: 3, recordIds: [String(other)] }, { hours: 3, recordIds: [String(lab)] }]) {
    const res = response(); await respondVaultAccessRequest(req(body), res); assert.equal(res.statusCode, 400);
  }
  assert.equal(update.mock.callCount(), 0);
  const start = Date.now();
  const ok = response();
  await respondVaultAccessRequest(req({ hours: 3, recordIds: [String(record)], prescriptionIds: [String(prescription)] }), ok);
  assert.equal(ok.statusCode, 200);
  assert.deepEqual(saved.recordIds, [String(record)]);
  assert.deepEqual(saved.prescriptionIds, [String(prescription)]);
  assert.equal(saved.approvedHours, 3);
  assert.ok(saved.expiresAt.getTime() >= start + 3 * 3600000 && saved.expiresAt.getTime() <= Date.now() + 3 * 3600000);
});
