import Joi from 'joi';
import mongoose from 'mongoose';
import Partner from '../models/Partner.js';
import User from '../models/User.js';
import { getAuditRequestId, writeAdminAuditEvent } from '../services/adminAuditEvent.service.js';
import { syncPartnerFacility } from '../services/partnerFacility.service.js';
import logger from '../utils/logger.js';

const types = Partner.schema.path('partnerType').enumValues;
const activeAccount = { role: 'Partner', status: 'Approved', isActive: { $ne: false } };
const activePartner = {
  verificationStatus: { $ne: 'Rejected' },
  $or: [{ isVerified: true }, { verificationStatus: 'Fully Operational' }],
};
const projection = 'clinicName partnerType description officialPhone officialEmail address facilities operatingHours isVerified verificationStatus hospitalDetails.beds ambulanceDetails chemistDetails createdAt updatedAt';
const objectId = (id) => typeof id === 'string' && /^[a-f\d]{24}$/i.test(id);
const optionalText = (max) => Joi.string().trim().max(max).allow('');
const clock = Joi.string().pattern(/^([01]\d|2[0-3]):[0-5]\d$/).allow('');
const count = Joi.number().integer().min(0).max(10_000);
const directoryQuery = Joi.object({
  search: optionalText(100).default(''),
  type: Joi.string().valid(...types),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(50).default(20),
});
const partnerPatch = Joi.object({
  expectedUpdatedAt: Joi.date().iso().required(),
  clinicName: Joi.string().trim().min(2).max(150),
  description: optionalText(2000),
  officialPhone: optionalText(30).pattern(/^[+\d().\s-]*$/),
  officialEmail: Joi.string().trim().max(254).email({ tlds: { allow: false } }).allow(''),
  address: Joi.object({
    street: optionalText(240), city: optionalText(100), state: optionalText(100),
    zipCode: optionalText(20), landmark: optionalText(150),
  }).min(1),
  facilities: Joi.array().items(Joi.string().trim().min(1).max(60)).max(30)
    .unique((first, second) => first.toLowerCase() === second.toLowerCase()),
  operatingHours: Joi.object({ openTime: clock.required(), closeTime: clock.required(), is24x7: Joi.boolean().strict().required() })
    .custom((hours, helpers) => !hours.is24x7 && (!hours.openTime !== !hours.closeTime ||
      (hours.openTime && hours.openTime === hours.closeTime)) ? helpers.error('any.invalid') : hours),
  beds: Joi.object({
    totalICUBeds: count.required(), availableICUBeds: count.max(Joi.ref('totalICUBeds')).required(),
    totalGeneralBeds: count.required(), availableGeneralBeds: count.max(Joi.ref('totalGeneralBeds')).required(),
  }),
  ambulance: Joi.object({ vehicleNumber: optionalText(24).required(), isAvailable: Joi.boolean().strict().required() }),
  homeDelivery: Joi.boolean().strict(),
}).min(2);

async function listPartners(req, res, deactivated) {
  const { value, error } = directoryQuery.validate(req.query);
  if (error) return res.status(400).json({ message: 'Invalid partner directory filters.' });
  const { search, type, page, limit } = value;
  try {
    const accountFilter = deactivated ? { ...activeAccount, isActive: false } : activeAccount;
    const userIds = await User.find(accountFilter).distinct('_id');
    const filter = { ...activePartner, user: { $in: userIds } };
    if (type) filter.partnerType = type;
    if (search) {
      const fields = ['clinicName', 'address.city', 'officialEmail'];
      filter.$and = search.split(/\s+/).map((term) => {
        const literal = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const match = new RegExp(literal, 'i');
        return { $or: fields.map((field) => ({ [field]: match })) };
      });
    }
    const [partners, total] = await Promise.all([
      Partner.find(filter).select(projection).sort({ clinicName: 1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
      Partner.countDocuments(filter),
    ]);
    return res.set('Cache-Control', 'private, no-store').json({ partners, total, hasMore: page * limit < total });
  } catch (failure) {
    logger.error('Partner directory failed', { errorName: failure.name, deactivated });
    return res.status(500).json({ message: 'Could not load the partner directory.' });
  }
}

export const listActivePartners = (req, res) => listPartners(req, res, false);
export const listDeactivatedPartners = (req, res) => listPartners(req, res, true);

const problem = (status, message) => Object.assign(new Error(message), { status });

async function findActivePartner(id, session = null) {
  if (!objectId(id)) throw problem(404, 'Active partner not found.');
  const partner = await Partner.findOne({ _id: id, ...activePartner }).session(session);
  if (!partner || !await User.exists({ _id: partner.user, ...activeAccount }).session(session)) {
    throw problem(404, 'Active partner not found.');
  }
  return partner;
}

const partnerView = (id) => Partner.findById(id).select(projection).lean();

export async function getActivePartner(req, res) {
  try {
    const partner = await findActivePartner(req.params.id);
    return res.set('Cache-Control', 'private, no-store').json(await partnerView(partner._id));
  } catch (failure) {
    if (failure.status === 404) return res.status(404).json({ message: failure.message });
    logger.error('Active partner lookup failed', { errorName: failure.name });
    return res.status(500).json({ message: 'Could not load this partner.' });
  }
}

export async function updateActivePartner(req, res) {
  const { value, error } = partnerPatch.validate(req.body);
  if (error) return res.status(400).json({ message: error.details[0].message });
  const { expectedUpdatedAt, address, operatingHours, beds, ambulance, homeDelivery, ...fields } = value;
  try {
    const id = await mongoose.connection.transaction(async (session) => {
      const partner = await findActivePartner(req.params.id, session);
      if (partner.updatedAt?.getTime() !== expectedUpdatedAt.getTime()) {
        throw problem(409, 'This partner was updated. Reload the profile before saving.');
      }

      partner.set(fields);
      for (const [key, val] of Object.entries(address ?? {})) partner.set('address.' + key, val);
      if (operatingHours) partner.set('operatingHours', operatingHours);
      if (beds) {
        if (partner.partnerType !== 'Hospital') throw problem(400, 'Bed capacity applies to hospitals.');
        partner.set('hospitalDetails.beds', beds);
      }
      if (ambulance) {
        if (partner.partnerType !== 'Ambulance') throw problem(400, 'Fleet settings apply to ambulance providers.');
        partner.set('ambulanceDetails', ambulance);
      }
      if (homeDelivery !== undefined) {
        if (!['Pharmacy', 'Chemist'].includes(partner.partnerType)) throw problem(400, 'Delivery applies to pharmacies and chemists.');
        partner.set('chemistDetails.homeDeliveryAvailable', homeDelivery);
      }
      if (!partner.isModified()) return partner._id;
      await partner.save({ session, validateModifiedOnly: true });
      if (fields.clinicName !== undefined || address) await syncPartnerFacility(partner, { session });
      await writeAdminAuditEvent({
        adminActorId: req.user._id, targetUserId: partner.user, action: 'PARTNER_PROFILE_UPDATED',
        requestId: getAuditRequestId(req),
      }, { session });
      return partner._id;
    });
    return res.set('Cache-Control', 'private, no-store').json(await partnerView(id));
  } catch (failure) {
    if ([400, 404, 409].includes(failure.status)) return res.status(failure.status).json({ message: failure.message });
    logger.error('Admin partner profile update failed', { errorName: failure.name });
    return res.status(500).json({ message: 'Could not save this partner profile.' });
  }
}
