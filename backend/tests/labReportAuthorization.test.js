import test from 'node:test';
import assert from 'node:assert/strict';
import LabReport from '../models/LabReport.js';
import Patient from '../models/Patient.js';
import Doctor from '../models/Doctor.js';
import Appointment from '../models/Appointment.js';
import AccessGrant from '../models/AccessGrant.js';
import { createLabReport, getPatientReports, uploadPartnerLabToVault } from '../controllers/labReport.controller.js';

const own = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const other = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const visitId = 'cccccccccccccccccccccccc';
const response = () => ({ code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } });
const chain = (rows) => ({ populate() { return this; }, sort: async () => rows });
const selectable = (value) => ({ select: async () => value });

function mockReads(t, { patient = { _id: own }, doctor = { _id: 'doc1' }, grant = null, authored = false } = {}) {
  const queries = [];
  t.mock.method(Patient, 'findOne', () => selectable(patient));
  t.mock.method(Doctor, 'findOne', () => selectable(doctor));
  t.mock.method(AccessGrant, 'findOne', () => selectable(grant));
  t.mock.method(LabReport, 'exists', async () => authored);
  t.mock.method(LabReport, 'find', (query) => { queries.push(query); return chain([{ _id: 'r1' }]); });
  return queries;
}

test('a patient can read only their own lab reports', async t => {
  const queries = mockReads(t);
  const res = response();
  await getPatientReports({ user: { _id: 'u1', role: 'Patient' }, params: { patientId: own } }, res);
  assert.equal(res.code, 200);
  assert.deepEqual(queries, [{ patient: own }]);

  const denied = response();
  await getPatientReports({ user: { _id: 'u1', role: 'Patient' }, params: { patientId: other } }, denied);
  assert.equal(denied.code, 403);
  assert.equal(queries.length, 1);
});

test('malformed patient identifiers are rejected before any query', async t => {
  const queries = mockReads(t);
  const res = response();
  await getPatientReports({ user: { _id: 'u1', role: 'Admin' }, params: { patientId: 'nope' } }, res);
  assert.equal(res.code, 400);
  assert.equal(queries.length, 0);
});

test('an unrelated doctor is denied and a Lab grant opens only that patient', async t => {
  let queries = mockReads(t, { authored: false });
  const unrelated = response();
  await getPatientReports({ user: { _id: 'u2', role: 'Doctor' }, params: { patientId: other } }, unrelated);
  assert.equal(unrelated.code, 403);
  assert.equal(queries.length, 0);

  t.mock.restoreAll();
  queries = mockReads(t, { grant: { _id: 'g1' } });
  const granted = response();
  await getPatientReports({ user: { _id: 'u2', role: 'Doctor' }, params: { patientId: other } }, granted);
  assert.equal(granted.code, 200);
  assert.deepEqual(queries, [{ patient: other }]);
});

test('a doctor without a grant sees only reports they wrote', async t => {
  const queries = mockReads(t, { authored: true });
  const res = response();
  await getPatientReports({ user: { _id: 'u2', role: 'Doctor' }, params: { patientId: other } }, res);
  assert.equal(res.code, 200);
  assert.deepEqual(queries[0], { patient: other, doctor: { $in: ['doc1', 'u2'] } });
});

test('other roles cannot read lab reports', async t => {
  mockReads(t);
  const res = response();
  await getPatientReports({ user: { _id: 'u3', role: 'Partner' }, params: { patientId: own } }, res);
  assert.equal(res.code, 403);
});

test('lab report writes derive the patient from the doctor\'s assigned visit', async t => {
  let appointmentQuery;
  let created;
  t.mock.method(Doctor, 'findOne', () => selectable({ _id: 'doc1' }));
  t.mock.method(Appointment, 'findOne', (query) => { appointmentQuery = query; return selectable({ _id: visitId, patient: own }); });
  t.mock.method(LabReport, 'create', async (doc) => { created = doc; return doc; });
  const res = response();
  await createLabReport({
    user: { _id: 'u2', role: 'Doctor' },
    body: { appointmentId: visitId, patientId: own, testName: 'CBC', resultSummary: 'Normal' },
  }, res);
  assert.equal(res.code, 201);
  assert.equal(appointmentQuery.doctor, 'doc1');
  assert.equal(created.patient, own);
  assert.equal(created.doctor, 'doc1');
});

test('lab report writes are refused for another patient, a missing visit, and lab partners', async t => {
  let writes = 0;
  t.mock.method(Doctor, 'findOne', () => selectable({ _id: 'doc1' }));
  t.mock.method(LabReport, 'create', async () => { writes += 1; });
  t.mock.method(Appointment, 'findOne', () => selectable({ _id: visitId, patient: own }));

  const mismatch = response();
  await createLabReport({ user: { _id: 'u2', role: 'Doctor' }, body: { appointmentId: visitId, patientId: other, testName: 'x', resultSummary: 'y' } }, mismatch);
  assert.equal(mismatch.code, 403);

  const missing = response();
  await createLabReport({ user: { _id: 'u2', role: 'Doctor' }, body: { testName: 'x', resultSummary: 'y' } }, missing);
  assert.equal(missing.code, 400);

  t.mock.method(Appointment, 'findOne', () => selectable(null));
  const unassigned = response();
  await createLabReport({ user: { _id: 'u2', role: 'Doctor' }, body: { appointmentId: visitId, testName: 'x', resultSummary: 'y' } }, unassigned);
  assert.equal(unassigned.code, 403);

  const partner = response();
  await createLabReport({ user: { _id: 'u4', role: 'Partner' }, body: { appointmentId: visitId, patientId: own, testName: 'x', resultSummary: 'y' } }, partner);
  assert.equal(partner.code, 403);

  const upload = response();
  await uploadPartnerLabToVault({
    user: { _id: 'u4', role: 'Partner' },
    body: { appointmentId: visitId, patientId: own },
    file: { buffer: Buffer.from('%PDF-1.4'), mimetype: 'application/pdf' },
  }, upload);
  assert.equal(upload.code, 403);
  assert.equal(writes, 0);
});
