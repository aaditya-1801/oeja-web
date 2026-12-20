import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import axios from 'axios';
import Patient from '../models/Patient.js';
import MedicalRecord from '../models/MedicalRecord.js';
import { previewMedicalRecord } from '../controllers/medicalRecord.controller.js';
import { documentFilename, sendRecordDocument } from '../utils/recordDocument.js';

const pdf = Buffer.from('%PDF-1.4\nSynthetic preview test');
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
const response = () => ({
  headers: {}, statusCode: 200,
  setHeader(name, value) { this.headers[name] = value; },
  status(code) { this.statusCode = code; return this; },
  send(body) { this.body = body; return this; },
  json(body) { this.body = body; return this; },
});

test('preview response uses actual file format and preserves original filename and extension', () => {
  assert.equal(documentFilename('Annual report', 'application/pdf'), 'Annual report.pdf');
  assert.equal(documentFilename('report.PDF', 'application/pdf'), 'report.PDF');
  assert.equal(documentFilename('photo.jpeg', 'image/jpeg'), 'photo.jpeg');
  assert.equal(documentFilename('folder/scan.jpg', 'image/jpeg'), 'scan.jpg');
  assert.match(documentFilename('a'.repeat(220), 'application/pdf'), /\.pdf$/);
  const res = response();
  sendRecordDocument(res, pdf, 'Annual report');
  assert.equal(res.headers['Content-Type'], 'application/pdf');
  assert.match(res.headers['Content-Disposition'], /^inline; filename="Annual report\.pdf"/);
  assert.equal(res.headers['Cache-Control'], 'no-store, private, max-age=0');
  assert.deepEqual(res.body, pdf);
  const image = response();
  sendRecordDocument(image, jpeg, 'scan.jpeg');
  assert.equal(image.headers['Content-Type'], 'image/jpeg');
  assert.match(image.headers['Content-Disposition'], /scan\.jpeg/);
  const invalid = response();
  sendRecordDocument(invalid, Buffer.from('<html>not a PDF</html>'), 'spoof.pdf');
  assert.equal(invalid.statusCode, 415);
});

test('legacy preview requires ownership and retrieves the original bytes even if the URL has no extension', async (t) => {
  const id = new mongoose.Types.ObjectId();
  const patientId = new mongoose.Types.ObjectId();
  const userId = new mongoose.Types.ObjectId();
  const req = { params: { id: String(id) }, user: { _id: userId } };
  const patient = { _id: patientId };
  t.mock.method(Patient, 'findOne', (query) => {
    assert.equal(query.user, userId);
    return { select: async () => patient };
  });
  let record = null;
  t.mock.method(MedicalRecord, 'findOne', async (query) => {
    assert.equal(query.patient, patientId);
    assert.equal(query._id, String(id));
    return record;
  });
  const remote = t.mock.method(axios, 'get', async (url, options) => {
    assert.equal(url, 'https://res.cloudinary.com/test/raw/upload/asset');
    assert.equal(options.maxRedirects, 0);
    return { data: pdf };
  });
  const denied = response();
  await previewMedicalRecord(req, denied);
  assert.equal(denied.statusCode, 404);
  assert.equal(remote.mock.callCount(), 0);
  record = { fileUrl: 'https://res.cloudinary.com/test/raw/upload/asset', diagnosis: 'Uploaded Report' };
  const found = response();
  await previewMedicalRecord(req, found);
  assert.equal(found.statusCode, 200);
  assert.match(found.headers['Content-Disposition'], /Uploaded Report\.pdf/);
  assert.deepEqual(found.body, pdf);
  record.fileUrl = 'http://localhost:5001/internal';
  const unsafe = response();
  await previewMedicalRecord(req, unsafe);
  assert.equal(unsafe.statusCode, 422);
  assert.equal(remote.mock.callCount(), 1);
});
