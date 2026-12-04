import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatAbhaNumber,
  maskAbhaNumber,
  maskAbhaAddress,
  matchName,
  matchYearOfBirth,
  birthYearIST,
} from '../utils/abhaMatch.js';
import { abhaVerifyInitSchema, abhaVerifyConfirmSchema } from '../validations/abha.validation.js';
import { normalizeAbhaProfile } from '../services/abdmClient.service.js';

test('ABHA number is normalised to 2-4-4-4 and masked', () => {
  assert.equal(formatAbhaNumber('91123456789012'), '91-1234-5678-9012');
  assert.equal(formatAbhaNumber('91-1234-5678-9012'), '91-1234-5678-9012');
  assert.equal(formatAbhaNumber('9112345'), '');
  assert.equal(maskAbhaNumber('91-1234-5678-9012'), 'XX-XXXX-XXXX-9012');
  assert.equal(maskAbhaAddress('ravi.kumar@sbx'), 'ra********@sbx');
});

test('name match allows a middle name but rejects a different person', () => {
  assert.equal(matchName({ firstName: 'Ravi', lastName: 'Sharma' }, 'Ravi Kumar Sharma'), true);
  assert.equal(matchName({ firstName: 'ravi', lastName: 'SHARMA' }, 'Ravi Sharma'), true);
  assert.equal(matchName({ firstName: 'Ravi', lastName: '' }, 'Ravi Sharma'), true);
  assert.equal(matchName({ firstName: 'Ravi', lastName: 'Sharma' }, 'Ravi Verma'), false);
  assert.equal(matchName({ firstName: 'Ravi', lastName: 'Sharma' }, 'Sharma Ravi'), false);
  assert.equal(matchName({ firstName: 'Ravi', lastName: 'Sharma' }, ''), false);
});

test('year of birth is read in India time', () => {
  // 1 Jan 1990 00:00 IST is stored as 31 Dec 1989 18:30 UTC.
  const istMidnight = new Date('1989-12-31T18:30:00.000Z');
  assert.equal(birthYearIST(istMidnight), 1990);
  assert.equal(matchYearOfBirth(istMidnight, '1990'), true);
  assert.equal(matchYearOfBirth(istMidnight, 1989), false);
  assert.equal(matchYearOfBirth(null, 1990), false);
});

test('init schema validates ABHA number vs address', () => {
  assert.equal(abhaVerifyInitSchema.validate({ loginHint: 'abha-number', abhaId: '91-1234-5678-9012' }).error, undefined);
  assert.equal(abhaVerifyInitSchema.validate({ loginHint: 'abha-number', abhaId: '91123456789012' }).value.otpChannel, 'mobile');
  assert.ok(abhaVerifyInitSchema.validate({ loginHint: 'abha-number', abhaId: 'ravi@sbx' }).error);
  assert.equal(abhaVerifyInitSchema.validate({ loginHint: 'abha-address', abhaId: 'ravi.kumar@sbx' }).error, undefined);
  assert.ok(abhaVerifyInitSchema.validate({ loginHint: 'abha-address', abhaId: 'ravi@gmail.com' }).error);
  assert.ok(abhaVerifyConfirmSchema.validate({ otp: '12345' }).error);
  assert.equal(abhaVerifyConfirmSchema.validate({ otp: '123456' }).error, undefined);
});

test('ABDM profile shapes are normalised', () => {
  const p = normalizeAbhaProfile({ ABHANumber: '91-1234-5678-9012', firstName: 'Ravi', lastName: 'Sharma', yearOfBirth: '1990', preferredAbhaAddress: 'ravi@sbx' });
  assert.deepEqual(p, { abhaNumber: '91-1234-5678-9012', abhaAddress: 'ravi@sbx', name: 'Ravi Sharma', yearOfBirth: 1990, gender: '' });
  assert.equal(normalizeAbhaProfile({ fullName: 'Ravi S', phrAddress: ['r@sbx'] }).abhaAddress, 'r@sbx');
});
