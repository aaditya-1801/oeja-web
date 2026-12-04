import { randomUUID } from 'node:crypto';
import VisitStep from '../models/VisitStep.js';

export const appendVisitStep = async ({
  bookingId,
  step,
  actorUserId,
  actorRole = 'Helper',
  requestId,
  occurredAt,
  attemptsRemaining = null,
  gps = null,
  note = '',
  VisitStepModel = VisitStep,
  session,
}) => {
  if (!session?.inTransaction?.()) throw new Error('Visit audit events require an active MongoDB transaction.');
  const doc = {
    eventId: randomUUID(),
    booking: bookingId,
    step,
    actorUser: actorUserId,
    actorRole,
    requestId,
    occurredAt,
    attemptsRemaining,
    note,
  };
  if (gps && Number.isFinite(gps.lat) && Number.isFinite(gps.lng)) {
    doc.gps = { lat: gps.lat, lng: gps.lng };
  }
  const [event] = await VisitStepModel.create([doc], { session });
  return event;
};

export const recordVisitStepDirect = async ({
  bookingId,
  step,
  actorUserId,
  actorRole = 'Helper',
  requestId,
  occurredAt = new Date(),
  gps = null,
  note = '',
  VisitStepModel = VisitStep,
}) => {
  const doc = {
    eventId: randomUUID(),
    booking: bookingId,
    step,
    actorUser: actorUserId,
    actorRole,
    requestId: requestId || randomUUID(),
    occurredAt,
    note,
  };
  if (gps && Number.isFinite(gps.lat) && Number.isFinite(gps.lng)) {
    doc.gps = { lat: gps.lat, lng: gps.lng };
  }
  return VisitStepModel.create(doc);
};
