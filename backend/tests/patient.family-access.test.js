import test from 'node:test';
import assert from 'node:assert/strict';
import { getAuthorizedPatientIds } from '../services/patientFamilyAccess.service.js';

const query = (value) => ({ select() { return this; }, async lean() { return value; } });

test('patient owner can book and track own record without a family grant', async () => {
  const ids = await getAuthorizedPatientIds({
    userId: 'owner-user', permission: 'canBook',
    patientModel: { findOne: () => query({ _id: 'own-patient' }) },
    accessModel: { find: () => query([]) },
  });
  assert.deepEqual(ids, ['own-patient']);
});

test('family booking and tracking depend on separate active permissions', async () => {
  const queries = [];
  const input = {
    userId: 'family-user',
    patientModel: { findOne: () => query(null) },
    accessModel: { find: (filter) => { queries.push(filter); return query([{ patient: 'shared-patient' }]); } },
  };
  const bookable = await getAuthorizedPatientIds({ ...input, permission: 'canBook' });
  const trackable = await getAuthorizedPatientIds({ ...input, permission: 'canTrack' });
  assert.deepEqual(bookable, ['shared-patient']);
  assert.deepEqual(trackable, ['shared-patient']);
  assert.deepEqual(queries.map((filter) => filter.canBook || filter.canTrack), [true, true]);
  assert.equal(queries.every((filter) => filter.revokedAt === null && filter.familyUser === 'family-user'), true);
});

test('unsupported access permissions fail closed', async () => {
  await assert.rejects(getAuthorizedPatientIds({ userId: 'u', permission: 'admin' }), /Unsupported patient access permission/);
  await assert.rejects(getAuthorizedPatientIds({ userId: 'u', permission: 'canView' }), /Unsupported patient access permission/);
});

test('tracking permission does not imply booking or cancellation permission', async () => {
  const accessModel = { find: (filter) => query(filter.canTrack ? [{ patient: 'tracked-patient' }] : []) };
  const patientModel = { findOne: () => query(null) };
  assert.deepEqual(await getAuthorizedPatientIds({ userId: 'family-user', permission: 'canTrack', patientModel, accessModel }), ['tracked-patient']);
  assert.deepEqual(await getAuthorizedPatientIds({ userId: 'family-user', permission: 'canBook', patientModel, accessModel }), []);
});
