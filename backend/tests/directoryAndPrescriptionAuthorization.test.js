import test from 'node:test';
import assert from 'node:assert/strict';
import Doctor from '../models/Doctor.js';
import Appointment from '../models/Appointment.js';
import MedicalRecord from '../models/MedicalRecord.js';
import { getAllDoctors } from '../controllers/doctor.controller.js';
import { createMedicalRecord } from '../controllers/medicalRecord.controller.js';

const response = () => ({
  code: 200, headers: {},
  status(code) { this.code = code; return this; },
  set(name, value) { this.headers[name] = value; return this; },
  json(body) { this.body = body; return this; },
});

function mockDirectory(t) {
  const seen = {};
  const query = {
    select(fields) { seen.select = fields; return query; },
    populate(path, fields) { seen.populate = [path, fields]; return query; },
    lean: async () => [],
    then(resolve) { return Promise.resolve([{ _id: 'd1' }]).then(resolve); },
  };
  t.mock.method(Doctor, 'find', (filter) => { seen.filter = filter; return query; });
  return seen;
}

test('every role receives the same directory projection without identity documents or contact details', async (t) => {
  for (const role of ['Patient', 'Doctor', 'Admin', 'Partner']) {
    const seen = mockDirectory(t);
    const res = response();
    await getAllDoctors({ user: { _id: 'u1', role }, query: {} }, res);
    assert.equal(res.code, 200, role);
    assert.ok(seen.select, `${role} projection applied`);
    assert.doesNotMatch(seen.select, /registrationDocuments|email|phone|verificationNotes/, role);
    assert.deepEqual(seen.populate, ['user', 'firstName lastName'], role);
    assert.equal(seen.filter.verificationStatus, 'Approved');
    t.mock.restoreAll();
  }
});

const visit = { _id: 'cccccccccccccccccccccccc', patient: 'p-own' };
function mockWrite(t, { doctor = { _id: 'doc1' }, appointment = visit } = {}) {
  let query; let created = 0; let record;
  t.mock.method(Doctor, 'findOne', async () => doctor);
  t.mock.method(Appointment, 'findOne', (q) => { query = q; return { select: async () => appointment }; });
  t.mock.method(MedicalRecord, 'create', async (doc) => { created += 1; record = doc; return doc; });
  return { query: () => query, created: () => created, record: () => record };
}
const body = (extra = {}) => ({ appointmentId: visit._id, diagnosis: 'Flu', medications: [], doctorNotes: 'n', ...extra });
const call = (b) => {
  const res = response();
  return createMedicalRecord({ user: { _id: 'u2', role: 'Doctor' }, body: b }, res).then(() => res);
};

test('a legacy prescription is written to the patient of the doctor\'s assigned visit', async (t) => {
  const m = mockWrite(t);
  const res = await call(body({ patientId: 'p-own' }));
  assert.equal(res.code, 201);
  assert.equal(m.record().patient, 'p-own');
  assert.equal(m.query().doctor, 'doc1');
  assert.deepEqual(m.query().status, { $nin: ['Pending', 'Scheduled', 'Cancelled', 'Rejected'] });
});

test('a legacy prescription cannot target another patient or an unassigned visit', async (t) => {
  let m = mockWrite(t);
  assert.equal((await call(body({ patientId: 'someone-else' }))).code, 403);
  assert.equal((await call({ diagnosis: 'x', patientId: 'p-own' })).code, 400);
  assert.equal(m.created(), 0);
  t.mock.restoreAll();
  m = mockWrite(t, { appointment: null });
  assert.equal((await call(body())).code, 403);
  assert.equal(m.created(), 0);
});
