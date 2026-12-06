import test from 'node:test';
import assert from 'node:assert/strict';
import User from '../models/User.js';
import Partner from '../models/Partner.js';
import { registerPartner } from '../controllers/auth.controller.js';
import { normalizeIndianMobile, validatePartnerRegistration } from '../validations/partner.validation.js';

const responseMock = () => ({ statusCode: 200, body: null, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } });

// Fabricated test persona.
const validBody = () => ({
  contactFullName: 'Asha Test Verma',
  contactRole: 'Owner',
  contactEmail: '  Asha.Test@Example.COM ',
  contactPhone: '+91 98110-00047',
  password: 'Str0ng!Pass',
  orgName: 'Test Care Hospital',
  partnerType: 'Hospital',
  registrationNumber: 'MH/REG-2024.01',
  address: '12 Test Road, Pune',
  officialPhone: '098110 00047',
  officialEmail: 'Desk@Example.com',
});

const files = { governmentIdProof: [{ path: 'https://files.example/gov.pdf' }], medicalRegistrationCert: [{ path: 'https://files.example/reg.pdf' }] };

async function withStubs(stubs, fn) {
  const originals = stubs.map(([model, key]) => [model, key, model[key]]);
  try {
    for (const [model, key, value] of stubs) model[key] = value;
    await fn();
  } finally {
    for (const [model, key, value] of originals) model[key] = value;
  }
}

test('normalizeIndianMobile reduces common formats to ten digits', () => {
  for (const input of ['+91 98110-00047', '919811000047', '098110 00047', '9811000047', '(98110) 00047']) {
    assert.equal(normalizeIndianMobile(input), '9811000047');
  }
});

test('valid registration is normalised: email lowercased, phones reduced, unknown fields dropped', () => {
  const { value, errors } = validatePartnerRegistration({ ...validBody(), role: 'Admin', isVerified: true });
  assert.equal(errors, undefined);
  assert.equal(value.contactEmail, 'asha.test@example.com');
  assert.equal(value.officialEmail, 'desk@example.com');
  assert.equal(value.contactPhone, '9811000047');
  assert.equal(value.officialPhone, '9811000047');
  assert.equal(Object.hasOwn(value, 'role'), false);
  assert.equal(Object.hasOwn(value, 'isVerified'), false);
});

test('invalid registration fields are rejected with field names', () => {
  const cases = [
    ['contactFullName', 'A1'],
    ['contactEmail', 'not-an-email'],
    ['contactPhone', '12345'],
    ['contactPhone', '5811000047'],
    ['password', 'short'],
    ['password', 'é'.repeat(40)],
    ['orgName', '--'],
    ['partnerType', 'Spa'],
    ['registrationNumber', 'ab'],
    ['address', 'x'],
    ['pincode', '01234'],
    ['establishmentYear', '1700'],
  ];
  for (const [field, bad] of cases) {
    const { errors } = validatePartnerRegistration({ ...validBody(), [field]: bad });
    assert.ok(errors?.some((e) => e.field === field), `${field}=${bad} should be rejected`);
  }
  const { errors } = validatePartnerRegistration({});
  for (const field of ['contactFullName', 'contactEmail', 'contactPhone', 'password', 'orgName', 'partnerType', 'registrationNumber', 'address']) {
    assert.ok(errors.some((e) => e.field === field), `${field} should be required`);
  }
});

test('invalid input returns 400 before any account is created', async () => {
  await withStubs([[User, 'create', async () => { throw new Error('must not create'); }]], async () => {
    const res = responseMock();
    await registerPartner({ body: { ...validBody(), contactPhone: '123' }, files }, res);
    assert.equal(res.statusCode, 400);
    assert.ok(res.body.errors.some((e) => e.field === 'contactPhone'));
  });
});

test('duplicate email or phone returns 409 without creating an account', async () => {
  for (const [taken, message] of [['email', /Email/], ['phone', /phone/]]) {
    await withStubs([
      [User, 'findOne', async (filter) => (Object.hasOwn(filter, taken) ? { _id: 'existing' } : null)],
      [User, 'create', async () => { throw new Error('must not create'); }],
    ], async () => {
      const res = responseMock();
      await registerPartner({ body: validBody(), files }, res);
      assert.equal(res.statusCode, 409);
      assert.match(res.body.message, message);
    });
  }
});

test('a failed partner profile removes the new login and maps the error', async () => {
  const deleted = [];
  const validationError = Object.assign(new Error('Partner validation failed'), { name: 'ValidationError', errors: { clinicName: {} } });
  await withStubs([
    [User, 'findOne', async () => null],
    [User, 'create', async (doc) => ({ _id: 'new-user', ...doc })],
    [User, 'findByIdAndDelete', async (id) => { deleted.push(id); }],
    [Partner, 'create', async () => { throw validationError; }],
  ], async () => {
    const res = responseMock();
    await registerPartner({ body: validBody(), files }, res);
    assert.equal(res.statusCode, 400);
    assert.deepEqual(deleted, ['new-user']);
  });
});

test('a duplicate-key race on the user returns 409', async () => {
  const dup = Object.assign(new Error('E11000'), { code: 11000, keyPattern: { authPhone: 1 } });
  await withStubs([
    [User, 'findOne', async () => null],
    [User, 'create', async () => { throw dup; }],
  ], async () => {
    const res = responseMock();
    await registerPartner({ body: validBody(), files }, res);
    assert.equal(res.statusCode, 409);
    assert.match(res.body.message, /phone/);
  });
});

test('successful registration stores normalised values and returns 201', async () => {
  let storedUser;
  let storedPartner;
  await withStubs([
    [User, 'findOne', async () => null],
    [User, 'create', async (doc) => { storedUser = doc; return { _id: 'new-user', status: 'Pending', ...doc }; }],
    [Partner, 'create', async (doc) => { storedPartner = doc; return { _id: 'new-partner', ...doc }; }],
  ], async () => {
    const res = responseMock();
    await registerPartner({ body: validBody(), files }, res);
    assert.equal(res.statusCode, 201);
    assert.equal(storedUser.email, 'asha.test@example.com');
    assert.equal(storedUser.phone, '9811000047');
    assert.equal(storedUser.firstName, 'Asha');
    assert.equal(storedUser.lastName, 'Test Verma');
    assert.equal(storedUser.role, 'Partner');
    assert.equal(storedPartner.clinicName, 'Test Care Hospital');
    assert.equal(storedPartner.officialPhone, '9811000047');
    assert.equal(storedPartner.establishmentYear, null);
    assert.equal(Object.hasOwn(res.body, 'password'), false);
  });
});
