import test from 'node:test';
import assert from 'node:assert/strict';
import User from '../models/User.js';
import Helper from '../models/Helper.js';

test('Helper is a distinct profile with pending verification and only unique KYC document types', async () => {
  const helper = new Helper({
    user: '64b000000000000000000001',
    documents: [
      { documentType: 'Kyc', objectKey: 'private/kyc/a', originalName: 'id.pdf', contentType: 'application/pdf', size: 10 },
      { documentType: 'PoliceVerification', objectKey: 'private/police/b', originalName: 'police.pdf', contentType: 'application/pdf', size: 12 },
    ],
  });
  await helper.validate();
  assert.equal(helper.verificationStatus, 'Pending');

  helper.documents.push({
    documentType: 'Kyc', objectKey: 'private/kyc/c', originalName: 'other.pdf', contentType: 'application/pdf', size: 8,
  });
  await assert.rejects(helper.validate(), /Each Helper verification document type may only be submitted once/);
});

test('Helper account role can sign in while verification stays on the Helper profile', async () => {
  const user = new User({
    firstName: 'Riya',
    lastName: 'Shah',
    email: 'riya@example.com',
    password: 'strong-pass-123',
    role: 'Helper',
    phone: '9876543210',
  });
  await user.validate();

  const helper = new Helper({ user: user._id });
  await helper.validate();
  assert.equal(user.status, 'Approved');
  assert.equal(helper.verificationStatus, 'Pending');
});

test('adding Helper preserves existing role approval defaults', async () => {
  const defaults = {};
  for (const role of ['Patient', 'Volunteer', 'Helper', 'Doctor', 'Partner']) {
    const user = new User({
      firstName: 'Test', lastName: 'User', email: `${role.toLowerCase()}@example.com`,
      password: 'strong-pass-123', role, phone: '9876543210',
    });
    await user.validate();
    defaults[role] = user.status;
  }

  assert.deepEqual(defaults, {
    Patient: 'Approved',
    Volunteer: 'Approved',
    Helper: 'Approved',
    Doctor: 'Pending',
    Partner: 'Pending',
  });
});

test('Helper cannot inherit Volunteer fields or reference an EmergencyRequest', () => {
  const helper = new Helper({ user: '64b000000000000000000001', isAvailable: true, activeEmergency: '64b000000000000000000002' });
  assert.equal(helper.isAvailable, undefined);
  assert.equal(helper.activeEmergency, undefined);
});
