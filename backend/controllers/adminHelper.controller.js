import mongoose from 'mongoose';
import Joi from 'joi';
import { effectiveApprovedServices } from '../services/rekhaServiceAccess.js';
import User from '../models/User.js';
import { notifyRegistration } from '../services/registrationReview.service.js';
import Helper from '../models/Helper.js';
import {
  createPrivateDocumentReadUrl,
  getKycReadUrlTtlSeconds,
} from '../services/privateObjectStorage.service.js';
import { getAuditRequestId, writeAdminAuditEvent } from '../services/adminAuditEvent.service.js';
import { REKHA_SERVICE_TYPES } from '../constants/rekha.js';
import logger from '../utils/logger.js';

const servicesUpdateSchema = Joi.object({
  approvedServices: Joi.array().items(Joi.string().valid(...REKHA_SERVICE_TYPES)).unique(),
  expectedApprovedServices: Joi.array().items(Joi.string().valid(...REKHA_SERVICE_TYPES)).unique(),
  trainingCompleted: Joi.boolean().strict(),
  eShramVerified: Joi.boolean().strict(),
  pmJayStatus: Joi.string().valid('not_enrolled', 'pending', 'enrolled'),
}).or('approvedServices', 'trainingCompleted', 'eShramVerified', 'pmJayStatus')
  .with('expectedApprovedServices', 'approvedServices').required();

const invalidId = (id) => !mongoose.Types.ObjectId.isValid(id);

const presentHelper = (helper) => ({
  id: helper._id,
  verificationStatus: helper.verificationStatus,
  documents: helper.documents.map(({ documentType, originalName, contentType, size, submittedAt }) => ({
    documentType,
    originalName,
    contentType,
    size,
    submittedAt,
  })),
  reviewedBy: helper.reviewedBy,
  reviewedAt: helper.reviewedAt,
  rejectionReason: helper.rejectionReason,
  locality: helper.locality || '',
  city: helper.city || '',
  gender: helper.gender || '',
  languages: helper.languages || [],
  skills: helper.skills || [],
  requestedServices: helper.requestedServices || ['hospital_visit'],
  approvedServices: helper.verificationStatus === 'Approved' ? effectiveApprovedServices(helper) : [],
  trainingCompleted: Boolean(helper.trainingCompleted),
  isOnline: Boolean(helper.isOnline),
  ratingAvg: helper.ratingAvg || 0,
  completedTripsCount: helper.completedTripsCount || 0,
  isOejaHero: Boolean(helper.isOejaHero),
  heroReason: helper.heroReason || '',
  welfare: helper.welfare || {},
  penaltyBalancePaise: helper.penaltyBalancePaise || 0,
  user: helper.user,
  createdAt: helper.createdAt,
});

export const createAdminHelperHandlers = ({
  HelperModel = Helper,
  UserModel = User,
  createReadUrl = createPrivateDocumentReadUrl,
  getReadUrlTtl = getKycReadUrlTtlSeconds,
  auditWriter = writeAdminAuditEvent,
  requestIdFor = getAuditRequestId,
  loggerImpl = logger,
  transaction = (callback) => mongoose.connection.transaction(callback),
} = {}) => {
  const listHelpersForReview = async (req, res) => {
    try {
      const status = req.query.status || 'Pending';
      if (!['Pending', 'Approved', 'Rejected'].includes(status)) {
        return res.status(400).json({ message: 'Invalid verification status.' });
      }
      const helpers = await HelperModel.find({ verificationStatus: status })
        .sort({ createdAt: 1 })
        .limit(100)
        .populate('user', 'firstName lastName email phone role');
      return res.json({ helpers: helpers.map(presentHelper) });
    } catch (error) {
      loggerImpl.error('listHelpersForReview failed', { adminId: req.user?._id, error });
      return res.status(500).json({ message: 'Unable to load Helper applications.' });
    }
  };

  const getHelperForReview = async (req, res) => {
    try {
      if (invalidId(req.params.helperId)) return res.status(400).json({ message: 'Invalid Helper ID.' });
      const helper = await HelperModel.findById(req.params.helperId)
        .populate('user', 'firstName lastName email phone role');
      if (!helper) return res.status(404).json({ message: 'Helper application not found.' });
      return res.json({ helper: presentHelper(helper) });
    } catch (error) {
      loggerImpl.error('getHelperForReview failed', { adminId: req.user?._id, error });
      return res.status(500).json({ message: 'Unable to load Helper application.' });
    }
  };

  const getHelperDocumentReadUrl = async (req, res) => {
    try {
      if (invalidId(req.params.helperId)) return res.status(400).json({ message: 'Invalid Helper ID.' });
      if (!['Kyc', 'PoliceVerification'].includes(req.params.documentType)) {
        return res.status(400).json({ message: 'Invalid verification document type.' });
      }
      const helper = await HelperModel.findById(req.params.helperId).select('documents +documents.objectKey');
      const document = helper?.documents.find((item) => item.documentType === req.params.documentType);
      if (!document) return res.status(404).json({ message: 'Verification document not found.' });
      const url = await createReadUrl(document.objectKey);

      await auditWriter({
        adminActorId: req.user._id,
        helperId: helper._id,
        action: 'HELPER_KYC_SIGNED_URL_ISSUED',
        requestId: requestIdFor(req),
      });
      return res.json({ url, expiresInSeconds: getReadUrlTtl() });
    } catch (error) {
      loggerImpl.error('getHelperDocumentReadUrl failed', { helperId: req.params.helperId, adminId: req.user?._id, error });
      return res.status(503).json({ message: 'Private document storage is unavailable.' });
    }
  };

  const reviewHelper = async (req, updates, requirements = {}) => {
    const status = updates.verificationStatus;
    const helper = await transaction(async (session) => {
      const reviewed = await HelperModel.findOneAndUpdate(
        { _id: req.params.helperId, verificationStatus: 'Pending', ...requirements },
        { $set: updates },
        { new: true, runValidators: true, session },
      ).populate('user', 'firstName lastName email phone role');
      if (!reviewed) return null;
      const account = await UserModel.updateOne(
        { _id: reviewed.user._id, role: 'Helper' }, { $set: { status } }, { session },
      );
      if (!account.matchedCount) throw new Error('Missing Helper account');
      await auditWriter({
        adminActorId: req.user._id,
        helperId: reviewed._id,
        action: status === 'Approved' ? 'HELPER_APPROVED' : 'HELPER_REJECTED',
        requestId: requestIdFor(req),
      }, { session });
      return reviewed;
    });
    if (helper) void notifyRegistration(helper.user, status);
    return helper;
  };

  const approveHelper = async (req, res) => {
    try {
      if (invalidId(req.params.helperId)) return res.status(400).json({ message: 'Invalid Helper ID.' });
      const requestedApprovedServices = Array.isArray(req.body?.approvedServices) && req.body.approvedServices.length
        ? req.body.approvedServices.filter((svc) => REKHA_SERVICE_TYPES.includes(svc))
        : ['hospital_visit'];

      const updateFields = {
        verificationStatus: 'Approved',
        reviewedBy: req.user._id,
        reviewedAt: new Date(),
        rejectionReason: '',
        approvedServices: requestedApprovedServices,
        approvedServicesExplicit: true,
      };
      if (req.body?.trainingCompleted !== undefined) {
        updateFields.trainingCompleted = Boolean(req.body.trainingCompleted);
        if (updateFields.trainingCompleted) updateFields.trainingCompletedAt = new Date();
      }

      const helper = await reviewHelper(req, updateFields, {
        'documents.documentType': { $all: ['Kyc', 'PoliceVerification'] },
      });
      if (!helper) return res.status(409).json({ message: 'Helper is not pending review or required documents are missing.' });
      loggerImpl.info('Helper approved by Admin', { helperId: helper._id, adminId: req.user._id, approvedServices: requestedApprovedServices });
      return res.json({ helper: presentHelper(helper) });
    } catch (error) {
      loggerImpl.error('approveHelper failed', { helperId: req.params.helperId, adminId: req.user?._id, error });
      return res.status(500).json({ message: 'Unable to approve Helper application.' });
    }
  };

  const updateHelperApprovedServices = async (req, res) => {
    try {
      if (invalidId(req.params.helperId)) return res.status(400).json({ message: 'Invalid Helper ID.' });
      const { error, value } = servicesUpdateSchema.validate(req.body);
      if (error) return res.status(400).json({ message: error.details[0].message });
      const updates = {};
      if (value.approvedServices) {
        updates.approvedServices = value.approvedServices;
        updates.requestedServices = value.approvedServices;
        updates.approvedServicesExplicit = true;
        if (!value.approvedServices.length) updates.isOnline = false;
      }
      if (value.trainingCompleted !== undefined) {
        updates.trainingCompleted = value.trainingCompleted;
        updates.trainingCompletedAt = value.trainingCompleted ? new Date() : null;
      }
      if (value.eShramVerified !== undefined) updates['welfare.eShramVerified'] = value.eShramVerified;
      if (value.pmJayStatus) updates['welfare.pmJayStatus'] = value.pmJayStatus;
      const helper = await transaction(async (session) => {
        if (value.expectedApprovedServices) {
          const current = await HelperModel.findOne({ _id: req.params.helperId, verificationStatus: 'Approved' }).session(session).lean();
          if (!current) return null;
          const previous = effectiveApprovedServices(current);
          if (previous.length !== value.expectedApprovedServices.length
              || !previous.every((service) => value.expectedApprovedServices.includes(service))) {
            throw Object.assign(new Error('Worker service permissions changed. Refresh and try again.'), { status: 409 });
          }
        }
        const updated = await HelperModel.findOneAndUpdate(
          { _id: req.params.helperId, verificationStatus: 'Approved' },
          { $set: updates }, { new: true, runValidators: true, session },
        ).populate('user', 'firstName lastName email phone role');
        if (!updated) return null;
        await auditWriter({
          adminActorId: req.user._id, helperId: updated._id,
          action: 'HELPER_SERVICES_UPDATED', requestId: requestIdFor(req),
        }, { session });
        return updated;
      });
      if (!helper) return res.status(404).json({ message: 'Approved Rekha worker not found.' });
      return res.json({ helper: presentHelper(helper) });
    } catch (error) {
      if (error.status === 409) return res.status(409).json({ message: error.message });
      loggerImpl.error('updateHelperApprovedServices failed', { helperId: req.params.helperId, error });
      return res.status(500).json({ message: 'Unable to update Helper services.' });
    }
  };

  const updateHelperHeroBadge = async (req, res) => {
    try {
      if (invalidId(req.params.helperId)) return res.status(400).json({ message: 'Invalid Helper ID.' });
      const isOejaHero = Boolean(req.body?.isOejaHero);
      const heroReason = typeof req.body?.heroReason === 'string' ? req.body.heroReason.trim() : '';
      const helper = await HelperModel.findOneAndUpdate(
        { _id: req.params.helperId, verificationStatus: 'Approved' },
        {
          $set: {
            isOejaHero,
            heroReason: isOejaHero ? heroReason : '',
            heroApprovedBy: isOejaHero ? req.user._id : null,
            heroApprovedAt: isOejaHero ? new Date() : null,
          },
        },
        { new: true },
      ).populate('user', 'firstName lastName email phone role');
      if (!helper) return res.status(404).json({ message: 'Approved Helper not found.' });
      return res.json({ helper: presentHelper(helper) });
    } catch (error) {
      loggerImpl.error('updateHelperHeroBadge failed', { helperId: req.params.helperId, error });
      return res.status(500).json({ message: 'Unable to update Oeja Hero badge.' });
    }
  };

  const rejectHelper = async (req, res) => {
    try {
      if (invalidId(req.params.helperId)) return res.status(400).json({ message: 'Invalid Helper ID.' });
      const helper = await reviewHelper(req, {
        verificationStatus: 'Rejected',
        reviewedBy: req.user._id,
        reviewedAt: new Date(),
        rejectionReason: req.body.reason,
      });
      if (!helper) return res.status(409).json({ message: 'Helper is not pending review.' });
      loggerImpl.info('Helper rejected by Admin', { helperId: helper._id, adminId: req.user._id });
      return res.json({ helper: presentHelper(helper) });
    } catch (error) {
      loggerImpl.error('rejectHelper failed', { helperId: req.params.helperId, adminId: req.user?._id, error });
      return res.status(500).json({ message: 'Unable to reject Helper application.' });
    }
  };

  return {
    listHelpersForReview,
    getHelperForReview,
    getHelperDocumentReadUrl,
    approveHelper,
    updateHelperApprovedServices,
    updateHelperHeroBadge,
    rejectHelper,
  };
};

const defaultHandlers = createAdminHelperHandlers();
export const listHelpersForReview = defaultHandlers.listHelpersForReview;
export const getHelperForReview = defaultHandlers.getHelperForReview;
export const getHelperDocumentReadUrl = defaultHandlers.getHelperDocumentReadUrl;
export const approveHelper = defaultHandlers.approveHelper;
export const updateHelperApprovedServices = defaultHandlers.updateHelperApprovedServices;
export const updateHelperHeroBadge = defaultHandlers.updateHelperHeroBadge;
export const rejectHelper = defaultHandlers.rejectHelper;
