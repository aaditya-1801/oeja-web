import transporter from '../config/emailConfig.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import AdminAuditEvent from '../models/AdminAuditEvent.js';
import { createAdminHelperHandlers } from '../controllers/adminHelper.controller.js';
import { getAuditRequestId } from '../services/adminAuditEvent.service.js';

const helperId = '507f1f77bcf86cd799439011';
const adminId = '507f191e810c19729de860ea';
const documentKey = 'rekha-kyc/private-object-key';

const makeResponse = () => ({
  statusCode: 200,
  body: null,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

const makeHelper = (verificationStatus = 'Approved') => ({
  _id: helperId,
  verificationStatus,
  documents: [{ documentType: 'Kyc', objectKey: documentKey, originalName: 'id.pdf', contentType: 'application/pdf', size: 10, submittedAt: new Date() }],
  reviewedBy: adminId,
  reviewedAt: new Date(),
  rejectionReason: '',
  user: { _id: '507f1f77bcf86cd799439222', role: 'Helper', email: 'applicant@example.test' },
  createdAt: new Date(),
});

test('successful approval and rejection write actor, helper, action and correlation ID after the state change', async (t) => {
  const mail = t.mock.method(transporter, 'sendMail', async () => {});
  const order = [];
  const events = [];
  const helper = makeHelper();
  const HelperModel = {
    findOneAndUpdate: () => ({
      populate: async () => { order.push('state-change'); return helper; },
    }),
  };
  const handlers = createAdminHelperHandlers({
    HelperModel,
    UserModel: { updateOne: async () => ({ matchedCount: 1 }) },
    transaction: callback => callback({}),
    auditWriter: async (event) => { order.push('audit'); events.push(event); },
    requestIdFor: (req) => req.headers['x-request-id'],
    loggerImpl: { info() {}, error() {} },
  });

  for (const [action, handler, body] of [
    ['HELPER_APPROVED', handlers.approveHelper, undefined],
    ['HELPER_REJECTED', handlers.rejectHelper, { reason: 'Could not verify.' }],
  ]) {
    const req = {
      params: { helperId },
      user: { _id: adminId },
      headers: { 'x-request-id': `${action.toLowerCase()}-request` },
      body,
    };
    const res = makeResponse();
    await handler(req, res);
    assert.equal(res.statusCode, 200);
    assert.equal(mail.mock.callCount(), events.length);
    assert.match(mail.mock.calls.at(-1).arguments[0].subject, action === 'HELPER_APPROVED' ? /approved/ : /rejected/);
    assert.deepEqual(order.slice(-2), ['state-change', 'audit']);
    assert.deepEqual(events.at(-1), {
      adminActorId: adminId,
      helperId,
      action,
      requestId: `${action.toLowerCase()}-request`,
    });
  }
});

test('failed approval or rejection does not create an audit event', async () => {
  const events = [];
  const handlers = createAdminHelperHandlers({
    transaction: callback => callback({}),
    HelperModel: { findOneAndUpdate: () => ({ populate: async () => null }) },
    auditWriter: async (event) => events.push(event),
    loggerImpl: { info() {}, error() {} },
  });
  const req = { params: { helperId }, user: { _id: adminId }, body: { reason: 'Reason.' } };
  const approveRes = makeResponse();
  const rejectRes = makeResponse();
  await handlers.approveHelper(req, approveRes);
  await handlers.rejectHelper(req, rejectRes);
  assert.equal(approveRes.statusCode, 409);
  assert.equal(rejectRes.statusCode, 409);
  assert.equal(events.length, 0);
});

test('KYC signed URL event is written only after signing and never contains URL or object key', async () => {
  const events = [];
  const order = [];
  const helper = makeHelper();
  const handlers = createAdminHelperHandlers({
    HelperModel: { findById: () => ({ select: async () => helper }) },
    createReadUrl: async (key) => {
      assert.equal(key, documentKey);
      order.push('signed');
      return 'https://signed.example.test/private?signature=secret';
    },
    getReadUrlTtl: () => 90,
    auditWriter: async (event) => { order.push('audit'); events.push(event); },
    requestIdFor: () => 'document-request-123',
    loggerImpl: { info() {}, error() {} },
  });
  const req = { params: { helperId, documentType: 'Kyc' }, user: { _id: adminId } };
  const res = makeResponse();
  await handlers.getHelperDocumentReadUrl(req, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.url, 'https://signed.example.test/private?signature=secret');
  assert.equal(res.body.expiresInSeconds, 90);
  assert.deepEqual(order, ['signed', 'audit']);
  assert.deepEqual(events[0], {
    adminActorId: adminId,
    helperId,
    action: 'HELPER_KYC_SIGNED_URL_ISSUED',
    requestId: 'document-request-123',
  });
  assert.equal(JSON.stringify(events[0]).includes(documentKey), false);
  assert.equal(JSON.stringify(events[0]).includes('https://'), false);
});

test('failed document signing does not create a successful-access event', async () => {
  let eventCount = 0;
  const handlers = createAdminHelperHandlers({
    HelperModel: { findById: () => ({ select: async () => makeHelper() }) },
    createReadUrl: async () => { throw new Error('S3 unavailable'); },
    auditWriter: async () => { eventCount += 1; },
    loggerImpl: { info() {}, error() {} },
  });
  const res = makeResponse();
  await handlers.getHelperDocumentReadUrl({ params: { helperId, documentType: 'Kyc' }, user: { _id: adminId } }, res);
  assert.equal(res.statusCode, 503);
  assert.equal(eventCount, 0);
});

test('audit events are insert-only and request IDs are sanitized or generated', async () => {
  await assert.rejects(AdminAuditEvent.updateOne({}, {}).exec(), /append-only/);
  await assert.rejects(AdminAuditEvent.deleteMany({}).exec(), /append-only/);

  const validReq = { headers: { 'x-request-id': 'gateway-req:123' } };
  assert.equal(getAuditRequestId(validReq), 'gateway-req:123');
  const invalidReq = { headers: { 'x-request-id': 'bad\r\nheader' } };
  assert.match(getAuditRequestId(invalidReq), /^[0-9a-f-]{36}$/i);
});
