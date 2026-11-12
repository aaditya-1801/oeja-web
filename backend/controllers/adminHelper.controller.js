import mongoose from 'mongoose';
import Helper from '../models/Helper.js';
import {
  createPrivateDocumentReadUrl,
  getKycReadUrlTtlSeconds,
} from '../services/privateObjectStorage.service.js';
import { getAuditRequestId, writeAdminAuditEvent } from '../services/adminAuditEvent.service.js';
import logger from '../utils/logger.js';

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
  user: helper.user,
  createdAt: helper.createdAt,
});

export const createAdminHelperHandlers = ({
  HelperModel = Helper,
  createReadUrl = createPrivateDocumentReadUrl,
  getReadUrlTtl = getKycReadUrlTtlSeconds,
  auditWriter = writeAdminAuditEvent,
  requestIdFor = getAuditRequestId,
  loggerImpl = logger,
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

      // Write only after signing succeeds. The URL and object key are never
      // included in the append-only audit event.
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

  const approveHelper = async (req, res) => {
    try {
      if (invalidId(req.params.helperId)) return res.status(400).json({ message: 'Invalid Helper ID.' });
      const helper = await HelperModel.findOneAndUpdate(
        {
          _id: req.params.helperId,
          verificationStatus: 'Pending',
          'documents.documentType': { $all: ['Kyc', 'PoliceVerification'] },
        },
        {
          $set: { verificationStatus: 'Approved', reviewedBy: req.user._id, reviewedAt: new Date(), rejectionReason: '' },
        },
        { new: true, runValidators: true },
      ).populate('user', 'firstName lastName email phone role');
      if (!helper) return res.status(409).json({ message: 'Helper is not pending review or required documents are missing.' });
      await auditWriter({
        adminActorId: req.user._id,
        helperId: helper._id,
        action: 'HELPER_APPROVED',
        requestId: requestIdFor(req),
      });
      loggerImpl.info('Helper approved by Admin', { helperId: helper._id, adminId: req.user._id });
      return res.json({ helper: presentHelper(helper) });
    } catch (error) {
      loggerImpl.error('approveHelper failed', { helperId: req.params.helperId, adminId: req.user?._id, error });
      return res.status(500).json({ message: 'Unable to approve Helper application.' });
    }
  };

  const rejectHelper = async (req, res) => {
    try {
      if (invalidId(req.params.helperId)) return res.status(400).json({ message: 'Invalid Helper ID.' });
      const helper = await HelperModel.findOneAndUpdate(
        { _id: req.params.helperId, verificationStatus: 'Pending' },
        {
          $set: {
            verificationStatus: 'Rejected',
            reviewedBy: req.user._id,
            reviewedAt: new Date(),
            rejectionReason: req.body.reason,
          },
        },
        { new: true, runValidators: true },
      ).populate('user', 'firstName lastName email phone role');
      if (!helper) return res.status(409).json({ message: 'Helper is not pending review.' });
      await auditWriter({
        adminActorId: req.user._id,
        helperId: helper._id,
        action: 'HELPER_REJECTED',
        requestId: requestIdFor(req),
      });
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
    rejectHelper,
  };
};

const defaultHandlers = createAdminHelperHandlers();
export const listHelpersForReview = defaultHandlers.listHelpersForReview;
export const getHelperForReview = defaultHandlers.getHelperForReview;
export const getHelperDocumentReadUrl = defaultHandlers.getHelperDocumentReadUrl;
export const approveHelper = defaultHandlers.approveHelper;
export const rejectHelper = defaultHandlers.rejectHelper;
