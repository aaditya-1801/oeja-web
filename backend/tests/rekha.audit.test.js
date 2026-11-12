import test from 'node:test';
import assert from 'node:assert/strict';
import RekhaAdminAuditEvent from '../models/RekhaAdminAuditEvent.js';

test('Rekha Admin audit event validates actor, hospital, action and request ID', async () => {
  const event = new RekhaAdminAuditEvent({
    adminActorId: '507f1f77bcf86cd799439011', hospitalId: '507f1f77bcf86cd799439012',
    action: 'HOSPITAL_UPDATED', requestId: 'request-123',
  });
  await assert.doesNotReject(event.validate());
});

test('Rekha Admin audit event rejects update and delete operations', async () => {
  await assert.rejects(RekhaAdminAuditEvent.updateOne({}, { $set: { action: 'REKHA_DISABLED' } }), /append-only/);
  await assert.rejects(RekhaAdminAuditEvent.deleteMany({}), /append-only/);
});
