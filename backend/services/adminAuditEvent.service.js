import crypto from 'node:crypto';
import AdminAuditEvent from '../models/AdminAuditEvent.js';

const validRequestId = (value) => typeof value === 'string'
  && value.length > 0
  && value.length <= 128
  && /^[A-Za-z0-9._:-]+$/.test(value);

export const getAuditRequestId = (req) => {
  if (validRequestId(req.requestId)) return req.requestId;
  const supplied = req.get?.('x-request-id') || req.headers?.['x-request-id'];
  req.requestId = validRequestId(supplied) ? supplied : crypto.randomUUID();
  return req.requestId;
};

export const createAdminAuditEventWriter = ({ AuditEventModel = AdminAuditEvent } = {}) => async ({
  adminActorId,
  helperId,
  targetUserId,
  action,
  requestId,
}, { session } = {}) => {
  const event = { adminActorId, ...(helperId && { helperId }), ...(targetUserId && { targetUserId }), action, requestId };
  if (!session) return AuditEventModel.create(event);
  const [saved] = await AuditEventModel.create([event], { session });
  return saved;
};

export const writeAdminAuditEvent = createAdminAuditEventWriter();
