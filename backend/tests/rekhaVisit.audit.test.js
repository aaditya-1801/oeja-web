import test from 'node:test';
import assert from 'node:assert/strict';
import VisitStep from '../models/VisitStep.js';
import { getMissingRekhaIndexes } from '../services/rekhaDatabaseReadiness.service.js';

test('VisitStep append-only model rejects update and delete paths', async () => {
  await assert.rejects(VisitStep.updateOne({}, { $set: { step: 'completed' } }), /append-only/);
  await assert.rejects(VisitStep.deleteMany({}), /append-only/);
});

test('Rekha readiness fails closed until the VisitStep event uniqueness index exists', async () => {
  const known = {
    rekhaslotinventories: [{ key: { hospital: 1, date: 1, slotStart: 1, offsetMinutes: 1, departmentKey: 1 }, unique: true }],
    patientfamilyaccesses: [{ key: { patient: 1, familyUser: 1 }, unique: true }],
    rekhabookings: [
      { key: { bookedBy: 1, idempotencyKey: 1 }, unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } },
      { key: { status: 1, assignmentState: 1, capacityReservationState: 1, assignmentNextActionAt: 1 } },
    ],
    rekhaassignmentoffers: [
      { key: { booking: 1, helper: 1 }, unique: true },
      { key: { booking: 1, sequence: 1 }, unique: true },
      { key: { booking: 1 }, unique: true, partialFilterExpression: { state: 'offered' } },
      { key: { helper: 1, state: 1, expiresAt: 1 } },
    ],
    rekhaoperationsalerts: [
      { key: { booking: 1, type: 1 }, unique: true },
      { key: { occurredAt: -1 } },
    ],
  };
  const db = { collection(name) { return { indexes: async () => known[name] || [] }; } };
  const missing = await getMissingRekhaIndexes(db);
  assert.deepEqual(missing, ['visitsteps:eventId']);
  known.visitsteps = [{ key: { eventId: 1 }, unique: true }];
  assert.deepEqual(await getMissingRekhaIndexes(db), []);
});
