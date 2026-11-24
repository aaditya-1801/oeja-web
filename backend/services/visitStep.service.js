import { randomUUID } from 'node:crypto';
import VisitStep from '../models/VisitStep.js';

export const appendVisitStep = async ({
  bookingId, step, actorUserId, requestId, occurredAt, attemptsRemaining = null,
  VisitStepModel = VisitStep, session,
}) => {
  if (!session?.inTransaction?.()) throw new Error('Visit audit events require an active MongoDB transaction.');
  const [event] = await VisitStepModel.create([{
    eventId: randomUUID(), booking: bookingId, step, actorUser: actorUserId,
    actorRole: 'Helper', requestId, occurredAt, attemptsRemaining,
  }], { session });
  return event;
};
