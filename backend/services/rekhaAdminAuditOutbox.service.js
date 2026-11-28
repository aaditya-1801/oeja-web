import mongoose from 'mongoose';
import Hospital from '../models/Hospital.js';
import RekhaAdminAuditEvent from '../models/RekhaAdminAuditEvent.js';
import logger from '../utils/logger.js';

export const appendHospitalAuditEvents = (hospital, events) => {
  hospital.auditOutbox ||= [];
  hospital.auditOutbox.push(...events);
};

const copyEventIdempotently = async (event, AuditModel = RekhaAdminAuditEvent) => {
  try {
    await AuditModel.create({
      _id: event._id, adminActorId: event.adminActorId, hospitalId: event.hospitalId,
      action: event.action, requestId: event.requestId, occurredAt: event.occurredAt,
      changedFields: event.changedFields || [],
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    const exists = await AuditModel.exists({ _id: event._id });
    if (!exists) throw error;
  }
};

export const relayHospitalAuditOutbox = async ({ hospitalModel = Hospital, AuditModel = RekhaAdminAuditEvent, limit = 100 } = {}) => {
  const hospitals = await hospitalModel.find({ 'auditOutbox.0': { $exists: true } }).select('+auditOutbox').limit(limit).lean();
  let delivered = 0;
  for (const hospital of hospitals) {
    for (const event of hospital.auditOutbox || []) {
      await copyEventIdempotently({ ...event, hospitalId: hospital._id }, AuditModel);
      await hospitalModel.updateOne({ _id: hospital._id, 'auditOutbox._id': event._id }, { $pull: { auditOutbox: { _id: event._id } } });
      delivered += 1;
    }
  }
  return delivered;
};

export const startHospitalAuditOutboxWorker = ({ intervalMs = Number(process.env.REKHA_AUDIT_OUTBOX_INTERVAL_MS) || 5000 } = {}) => {
  const timer = setInterval(() => relayHospitalAuditOutbox().catch((error) => logger.error('Rekha Admin audit outbox relay failed', { error })), intervalMs);
  timer.unref?.();
  return timer;
};

export const makeHospitalAuditOutboxEvent = ({ adminActorId, action, requestId, changedFields = [] }) => ({
  _id: new mongoose.Types.ObjectId(), adminActorId, action, requestId, occurredAt: new Date(), changedFields: [...new Set(changedFields)].slice(0, 16),
});
