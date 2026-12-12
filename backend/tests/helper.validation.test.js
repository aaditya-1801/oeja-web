import test from 'node:test';
import assert from 'node:assert/strict';
import { registerSchema } from '../validations/auth.validation.js';
import { helperRegistrationSchema, helperRejectionSchema } from '../validations/helper.validation.js';

test('Helper registration accepts valid identity fields and normalizes email', () => {
  const { error, value } = helperRegistrationSchema.validate({
    firstName: 'Riya',
    lastName: 'Shah',
    email: 'RIYA@example.com',
    password: 'strong-pass-123',
    phone: '9876543210',
  });

  assert.equal(error, undefined);
  assert.equal(value.email, 'riya@example.com');
  assert.equal('role' in value, false);

  const roleOverride = helperRegistrationSchema.validate({
    firstName: 'Riya', lastName: 'Shah', email: 'riya@example.com',
    password: 'strong-pass-123', phone: '9876543210', role: 'Volunteer',
  });
  assert.ok(roleOverride.error);
});

test('Helper registration rejects invalid email, weak password, and malformed phone', () => {
  const { error } = helperRegistrationSchema.validate({
    firstName: 'Riya',
    lastName: 'Shah',
    email: 'not-an-email',
    password: 'short',
    phone: '123',
  }, { abortEarly: false });

  assert.ok(error);
  assert.ok(error.details.length >= 3);
});

test('shared registration only allows Patient and rejects Helper, Volunteer, and privileged roles', () => {
  const { error } = registerSchema.validate({
    firstName: 'Riya',
    lastName: 'Shah',
    email: 'riya@example.com',
    password: 'strong-pass-123',
    phone: '9876543210',
    role: 'Helper',
  });

  assert.ok(error);
  assert.match(error.message, /Role must be Patient/);

  for (const role of ['Admin', 'Doctor', 'Partner', 'Volunteer']) {
    const escalation = registerSchema.validate({
      firstName: 'Riya', lastName: 'Shah', email: 'riya@example.com',
      password: 'strong-pass-123', phone: '9876543210', role,
    });
    assert.ok(escalation.error, `${role} must not be self-selected`);
  }

  const helperRoleOverride = helperRegistrationSchema.validate({
    firstName: 'Riya', lastName: 'Shah', email: 'riya@example.com',
    password: 'strong-pass-123', phone: '9876543210', role: 'Admin',
  });
  assert.ok(helperRoleOverride.error, 'dedicated Helper registration must reject role overrides');
});

test('Helper registration accepts full profile fields including empty optional strings', () => {
  const { error, value } = helperRegistrationSchema.validate({
    firstName: 'Riya',
    lastName: 'Shah',
    email: 'RIYA@example.com',
    password: 'strong-pass-123',
    phone: '9876543210',
    gender: 'Female',
    locality: '',
    city: '',
    privateAddress: '',
    languages: '',
    skills: '',
    requestedServices: '',
  });
  assert.equal(error, undefined);
  assert.equal(value.email, 'riya@example.com');
});

test('Helper rejection requires a non-empty bounded reason', () => {
  assert.ok(helperRejectionSchema.validate({ reason: 'Documents could not be verified.' }).error === undefined);
  assert.ok(helperRejectionSchema.validate({ reason: '   ' }).error);
  assert.ok(helperRejectionSchema.validate({ reason: 'x'.repeat(501) }).error);
});
