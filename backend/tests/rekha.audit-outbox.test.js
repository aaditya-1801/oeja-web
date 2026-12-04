import test from 'node:test';
import assert from 'node:assert/strict';
import { relayHospitalAuditOutbox } from '../services/rekhaAdminAuditOutbox.service.js';

test('failed audit delivery retains the durable outbox item and retry inserts once', async () => {
  const event = { _id: 'event-1', adminActorId: 'admin-1', action: 'HOSPITAL_UPDATED', requestId: 'req-1', occurredAt: new Date(), changedFields: ['bookingConfig'] };
  const hospital = { _id: 'hospital-1', auditOutbox: [event] };
  let failures = 1;
  let inserted = 0;
  const hospitalModel = {
    find: () => ({ select() { return this; }, limit() { return this; }, async lean() { return [{ _id: hospital._id, auditOutbox: [...hospital.auditOutbox] }]; } }),
    async updateOne(_filter, update) { hospital.auditOutbox = hospital.auditOutbox.filter((item) => item._id !== update.$pull.auditOutbox._id); return { modifiedCount: 1 }; },
  };
  const AuditModel = {
    async create() { if (failures-- > 0) throw new Error('temporary audit database failure'); inserted += 1; },
    async exists() { return false; },
  };
  await assert.rejects(relayHospitalAuditOutbox({ hospitalModel, AuditModel }), /temporary audit database failure/);
  assert.equal(hospital.auditOutbox.length, 1);
  assert.equal(await relayHospitalAuditOutbox({ hospitalModel, AuditModel }), 1);
  assert.equal(hospital.auditOutbox.length, 0);
  assert.equal(inserted, 1);
});
