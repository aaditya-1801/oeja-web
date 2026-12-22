import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import transporter from '../config/emailConfig.js';
import jwt from 'jsonwebtoken';
import { createServer } from 'node:http';
import User from '../models/User.js';
import Helper from '../models/Helper.js';
import AdminAuditEvent from '../models/AdminAuditEvent.js';
import adminRoutes from '../routes/admin.routes.js';
import helperRoutes, { approvedHelperDutyAccess } from '../routes/helper.routes.js';
import { signAccess } from '../src/modules/auth/crypto.js';

const startServer = async (app) => {
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))),
  };
};

test('old tokens cannot access Helper profiles or duties before review', async (t) => {
  const originalSecret = process.env.JWT_SECRET;
  const originalAccessSecret = process.env.JWT_ACCESS_SECRET;
  const originalFindById = User.findById;
  const originalFindOne = Helper.findOne;
  process.env.JWT_SECRET = 'phase1-security-test-secret';
  const users = new Map();
  let verificationStatus = 'Pending';
  User.findById = (id) => ({ select: async () => users.get(String(id)) });
  Helper.findOne = () => ({
    select: async () => ({
      _id: 'helper-id',
      verificationStatus,
      documents: [{ documentType: 'Kyc', originalName: 'id.pdf', objectKey: 'private-secret-key', submittedAt: new Date() }],
      reviewedAt: null,
      rejectionReason: verificationStatus === 'Rejected' ? 'Needs review.' : '',
    }),
  });
  t.after(() => {
    User.findById = originalFindById;
    Helper.findOne = originalFindOne;
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
    if (originalAccessSecret === undefined) delete process.env.JWT_ACCESS_SECRET;
    else process.env.JWT_ACCESS_SECRET = originalAccessSecret;
  });

  const app = express();
  app.use('/helper', helperRoutes);
  app.get('/helper/duty/ping', (_req, res) => res.json({ allowed: true }));
  app.get('/future-duty', ...approvedHelperDutyAccess, (_req, res) => res.json({ allowed: true }));
  const server = await startServer(app);
  t.after(() => server.close());

  for (verificationStatus of ['Pending', 'Rejected']) {
    const id = verificationStatus === 'Pending'
      ? '507f1f77bcf86cd799439201'
      : '507f1f77bcf86cd799439202';
    users.set(id, { _id: id, role: 'Helper', status: 'Approved', isActive: true });
    const token = jwt.sign({ id }, process.env.JWT_SECRET);
    const headers = { authorization: `Bearer ${token}` };
    const statusResponse = await fetch(`${server.url}/helper/me`, { headers });
    assert.equal(statusResponse.status, 401);
    const dutyResponse = await fetch(`${server.url}/helper/duty/ping`, { headers });
    assert.equal(dutyResponse.status, 401);
    assert.equal((await fetch(`${server.url}/helper/jobs`, { headers })).status, 401);
    assert.equal((await fetch(`${server.url}/helper/assignments`, { headers })).status, 401);
    assert.equal((await fetch(`${server.url}/helper/jobs/507f1f77bcf86cd799439011/accept`, { method: 'POST', headers })).status, 401);
  }

  verificationStatus = 'Approved';
  const approvedId = '507f1f77bcf86cd799439203';
  users.set(approvedId, { _id: approvedId, role: 'Helper', status: 'Approved', isActive: true });
  const approvedToken = jwt.sign({ id: approvedId }, process.env.JWT_SECRET);
  const approvedHeaders = { authorization: `Bearer ${approvedToken}` };
  const approvedDuty = await fetch(`${server.url}/helper/duty/ping`, { headers: approvedHeaders });
  assert.equal(approvedDuty.status, 200);
  const approvedExternalDuty = await fetch(`${server.url}/future-duty`, { headers: approvedHeaders });
  assert.equal(approvedExternalDuty.status, 200);
});

test('only Admins reach Helper approval, rejection, and KYC document URL controllers', async (t) => {
  const originalSecret = process.env.JWT_SECRET;
  const originalAccessSecret = process.env.JWT_ACCESS_SECRET;
  t.mock.method(Helper, 'findOne', () => ({ select: async () => ({ verificationStatus: 'Approved' }) }));
  t.mock.method(mongoose.connection, 'transaction', callback => callback({}));
  t.mock.method(User, 'updateOne', async () => ({ matchedCount: 1 }));
  t.mock.method(transporter, 'sendMail', async () => {});
  const originalAws = {
    region: process.env.AWS_REGION,
    defaultRegion: process.env.AWS_DEFAULT_REGION,
    bucket: process.env.REKHA_PRIVATE_BUCKET,
  };
  const originalFindById = User.findById;
  const originalFindOneAndUpdate = Helper.findOneAndUpdate;
  const originalHelperFindById = Helper.findById;
  const originalAuditCreate = AdminAuditEvent.create;
  process.env.JWT_SECRET = 'phase1-admin-test-secret';
  process.env.JWT_ACCESS_SECRET = 'phase1-admin-access-test-secret';
  delete process.env.AWS_REGION;
  delete process.env.AWS_DEFAULT_REGION;
  delete process.env.REKHA_PRIVATE_BUCKET;
  const users = new Map();
  const auditEvents = [];
  User.findById = (id) => ({ select: async () => users.get(String(id)) });
  const presentable = {
    _id: '507f1f77bcf86cd799439011',
    verificationStatus: 'Approved',
    documents: [{ documentType: 'Kyc', originalName: 'id.pdf', contentType: 'application/pdf', size: 12, submittedAt: new Date(), objectKey: 'private-secret-key' }],
    reviewedBy: 'admin-id',
    reviewedAt: new Date(),
    rejectionReason: '',
    user: { _id: '507f1f77bcf86cd799439211', role: 'Helper', email: 'test@example.test' },
    createdAt: new Date(),
  };
  Helper.findOneAndUpdate = () => ({ populate: async () => presentable });
  Helper.findById = () => ({
    select: async () => ({ documents: [{ documentType: 'Kyc', objectKey: 'private-key' }] }),
  });
  AdminAuditEvent.create = async (event) => {
    auditEvents.push(event[0]);
    return event;
  };
  t.after(() => {
    User.findById = originalFindById;
    Helper.findOneAndUpdate = originalFindOneAndUpdate;
    Helper.findById = originalHelperFindById;
    AdminAuditEvent.create = originalAuditCreate;
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
    if (originalAccessSecret === undefined) delete process.env.JWT_ACCESS_SECRET;
    else process.env.JWT_ACCESS_SECRET = originalAccessSecret;
    for (const [key, value] of Object.entries(originalAws)) {
      const envKey = key === 'defaultRegion' ? 'AWS_DEFAULT_REGION' : key === 'bucket' ? 'REKHA_PRIVATE_BUCKET' : 'AWS_REGION';
      if (value === undefined) delete process.env[envKey];
      else process.env[envKey] = value;
    }
  });

  const app = express();
  app.use(express.json());
  app.use('/admin', adminRoutes);
  const server = await startServer(app);
  t.after(() => server.close());

  const helperId = '507f1f77bcf86cd799439011';
  const adminPaths = [
    { method: 'PUT', path: `/admin/rekha-helpers/${helperId}/approve` },
    { method: 'PUT', path: `/admin/rekha-helpers/${helperId}/reject`, body: { reason: 'Document did not verify.' } },
    { method: 'GET', path: `/admin/rekha-helpers/${helperId}/documents/Kyc` },
  ];
  const roleTestIds = {
    Helper: '507f1f77bcf86cd799439211',
    Volunteer: '507f1f77bcf86cd799439212',
    Patient: '507f1f77bcf86cd799439213',
  };
  for (const role of ['Helper', 'Volunteer', 'Patient']) {
    const id = roleTestIds[role];
    users.set(id, { _id: id, role, status: 'Approved', isActive: true });
    const token = role === 'Volunteer'
      ? signAccess({ _id: id, role }, true)
      : jwt.sign({ id }, process.env.JWT_SECRET);
    for (const entry of adminPaths) {
      const response = await fetch(`${server.url}${entry.path}`, {
        method: entry.method,
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', 'x-request-id': 'unauthorized-test' },
        body: entry.body ? JSON.stringify(entry.body) : undefined,
      });
      assert.equal(response.status, 403, `${role} must be denied ${entry.method} ${entry.path}`);
    }
  }
  assert.equal(auditEvents.length, 0, 'unauthorized Admin actions must not create audit events');

  const adminId = '507f1f77bcf86cd799439214';
  users.set(adminId, { _id: adminId, role: 'Admin', status: 'Approved', isActive: true });
  const adminToken = signAccess({ _id: adminId, role: 'Admin' }, true);
  const adminHeaders = { authorization: `Bearer ${adminToken}`, 'content-type': 'application/json', 'x-request-id': 'approve-request-1' };
  const approvedResponse = await fetch(`${server.url}/admin/rekha-helpers/${helperId}/approve`, { method: 'PUT', headers: adminHeaders });
  assert.equal(approvedResponse.status, 200);
  const approvedBody = await approvedResponse.json();
  assert.equal('objectKey' in approvedBody.helper.documents[0], false);
  assert.deepEqual(auditEvents[0], {
    adminActorId: adminId,
    helperId,
    action: 'HELPER_APPROVED',
    requestId: 'approve-request-1',
  });
  assert.equal((await fetch(`${server.url}/admin/rekha-helpers/${helperId}/reject`, {
    method: 'PUT', headers: { ...adminHeaders, 'x-request-id': 'reject-request-1' }, body: JSON.stringify({ reason: 'Document did not verify.' }),
  })).status, 200);
  assert.equal(auditEvents[1].action, 'HELPER_REJECTED');
  assert.equal(auditEvents[1].requestId, 'reject-request-1');
  // Admin authorization passes; storage is deliberately unconfigured in this test.
  assert.equal((await fetch(`${server.url}/admin/rekha-helpers/${helperId}/documents/Kyc`, { headers: adminHeaders })).status, 503);
  assert.equal(auditEvents.length, 2, 'failed signed URL generation must not create an audit event');
});
