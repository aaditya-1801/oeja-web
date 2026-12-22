import Joi from 'joi';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Helper from '../models/Helper.js';
import Partner from '../models/Partner.js';
import Doctor from '../models/Doctor.js';
import RekhaBooking from '../models/RekhaBooking.js';
import RekhaShift from '../models/RekhaShift.js';
import { RefreshToken } from '../src/modules/auth/models.js';
import { getAuditRequestId, writeAdminAuditEvent } from '../services/adminAuditEvent.service.js';
import { effectiveApprovedServices } from '../services/rekhaServiceAccess.js';
import { REKHA_SERVICE_LABELS } from '../constants/rekha.js';
import { getIO } from '../sockets/index.js';
import logger from '../utils/logger.js';

const roles = User.schema.path('role').enumValues;
const publicFields = '_id firstName lastName email phone role isActive createdAt';
const accessBody = Joi.object({
  active: Joi.boolean().strict().required(),
  expectedActive: Joi.boolean().strict().required(),
}).required();
const querySchema = Joi.object({
  search: Joi.string().trim().allow('').max(100).default(''),
  role: Joi.string().valid(...roles),
  access: Joi.string().valid('active', 'suspended'),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(50).default(25),
});

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const byUser = (rows) => new Map(rows.map((item) => [String(item.user), item]));
const accessView = (user) => ({
  id: String(user._id), name: [user.firstName, user.lastName].filter(Boolean).join(' '),
  email: user.email ?? '', phone: user.phone ?? '', role: user.role,
  active: user.isActive !== false, canChangeAccess: user.role !== 'Admin', createdAt: user.createdAt,
});

export const listApprovedUsers = async (req, res) => {
  const { error, value } = querySchema.validate(req.query);
  if (error) return res.status(400).json({ message: 'Invalid user directory filters.' });
  const { search, role, access, page, limit } = value;
  const filter = { status: 'Approved' };
  if (role) filter.role = role;
  if (access) filter.isActive = access === 'active' ? { $ne: false } : false;
  if (search) {
    filter.$and = search.split(/\s+/).map((term) => ({
      $or: ['firstName', 'lastName', 'email', 'phone'].map((field) => ({ [field]: new RegExp(escapeRegex(term), 'i') })),
    }));
  }

  try {
    const [users, count] = await Promise.all([
      User.find(filter).select(publicFields).sort({ firstName: 1, lastName: 1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
      User.countDocuments(filter),
    ]);
    const ids = (type) => users.filter((user) => user.role === type).map((user) => user._id);
    const [helpers, partners, doctors] = await Promise.all([
      Helper.find({ user: { $in: ids('Helper') } }).select('user verificationStatus requestedServices approvedServices approvedServicesExplicit').lean(),
      Partner.find({ user: { $in: ids('Partner') } }).select('user clinicName partnerType verificationStatus').lean(),
      Doctor.find({ user: { $in: ids('Doctor') } }).select('user specialization verificationStatus').lean(),
    ]);
    const helperByUser = byUser(helpers);
    const partnerByUser = byUser(partners);
    const doctorByUser = byUser(doctors);
    const result = users.map((user) => {
      const key = String(user._id);
      const helper = helperByUser.get(key);
      const partner = partnerByUser.get(key);
      const doctor = doctorByUser.get(key);
      return {
        ...accessView(user),
        ...(helper && { helper: {
          id: String(helper._id), verification: helper.verificationStatus,
          services: helper.verificationStatus === 'Approved' ? effectiveApprovedServices(helper) : [],
        } }),
        ...(partner && { partner: { id: String(partner._id), name: partner.clinicName, type: partner.partnerType, verification: partner.verificationStatus } }),
        ...(doctor && { doctor: { specialty: doctor.specialization, verification: doctor.verificationStatus } }),
      };
    });
    return res.set('Cache-Control', 'private, no-store').json({
      users: result, total: count, page, hasMore: page * limit < count, roles, rekhaServices: REKHA_SERVICE_LABELS,
    });
  } catch (failure) {
    logger.error('Approved user directory failed', { errorName: failure.name });
    return res.status(500).json({ message: 'Could not load approved users.' });
  }
};

const conflict = (message) => Object.assign(new Error(message), { status: 409 });

export const updateUserAccess = async (req, res) => {
  const { userId } = req.params;
  if (!/^[a-f\d]{24}$/i.test(userId)) return res.status(404).json({ message: 'Account not found.' });
  const { error, value } = accessBody.validate(req.body);
  if (error) return res.status(400).json({ message: 'Select an access setting and provide the displayed account state.' });

  try {
    const updated = await mongoose.connection.transaction(async (session) => {
      const target = await User.findOne({ _id: userId, status: 'Approved' }).select(publicFields).session(session);
      if (!target) throw Object.assign(new Error('Approved account not found.'), { status: 404 });
      if (target.role === 'Admin') throw Object.assign(new Error('Administrator access is managed separately.'), { status: 403 });
      const current = target.isActive !== false;
      if (current === value.active) return accessView(target);
      if (current !== value.expectedActive) throw conflict('Account access changed. Refresh and try again.');

      if (!value.active && target.role === 'Helper') {
        const helper = await Helper.findOneAndUpdate({ user: target._id }, { $set: { isOnline: false }, $inc: { __v: 1 } },
          { session, new: true }).select('_id').lean();
        if (helper && (await RekhaBooking.exists({
          helper: helper._id, status: 'confirmed', visitStatus: { $nin: ['service_ended', 'completed', 'closed'] },
        }).session(session) || await RekhaShift.exists({
          replacementHelper: helper._id, status: { $in: ['handover_pending', 'overlap_in_progress'] },
        }).session(session))) {
          throw conflict('This worker has a Rekha visit or handover in progress. Resolve the assignment before suspending sign-in.');
        }
      }

      target.isActive = value.active;
      await target.save({ session, validateModifiedOnly: true });
      if (!value.active) await RefreshToken.updateMany({ userId: target._id, state: { $ne: 'revoked' } }, { $set: { state: 'revoked' } }, { session });
      await writeAdminAuditEvent({
        adminActorId: req.user._id, targetUserId: target._id,
        action: value.active ? 'USER_ACCESS_RESTORED' : 'USER_ACCESS_SUSPENDED', requestId: getAuditRequestId(req),
      }, { session });
      return accessView(target);
    });
    if (!updated.active) {
      try { getIO().in(updated.id).disconnectSockets(true); } catch { /* optional socket server */ }
    }
    return res.set('Cache-Control', 'private, no-store').json({ user: updated });
  } catch (failure) {
    if ([403, 404, 409].includes(failure.status)) return res.status(failure.status).json({ message: failure.message });
    logger.error('Account access update failed', { errorName: failure.name, code: failure.code });
    return res.status(500).json({ message: 'Could not update account access.' });
  }
};
