import User from '../models/User.js';
import Helper from '../models/Helper.js';
import generateToken, { generateRefreshToken } from '../utils/generateToken.js';
import { uploadHelperDocuments } from '../services/helperDocumentUpload.service.js';
import { queueCleanupJournal } from '../services/privateObjectCleanup.service.js';
import { hasValidHelperDocumentSignature } from '../validations/helperDocument.validation.js';
import { REKHA_SERVICE_TYPES } from '../constants/rekha.js';
import logger from '../utils/logger.js';

const toStringList = (value) => {
  if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean);
  if (typeof value === 'string') return value.split(',').map((item) => item.trim()).filter(Boolean);
  return [];
};

export const registerHelper = async (req, res) => {
  let user;
  let helper;
  let uploadedDocuments;
  try {
    const kycFile = req.files?.kycDocument?.[0];
    const policeFile = req.files?.policeVerificationDocument?.[0];
    if (!kycFile || !policeFile) {
      return res.status(400).json({ message: 'KYC and police-verification documents are both required.' });
    }
    if (!hasValidHelperDocumentSignature(kycFile) || !hasValidHelperDocumentSignature(policeFile)) {
      return res.status(400).json({ message: 'A document file does not match its declared PDF, JPEG, or PNG format.' });
    }

    const email = req.body.email.toLowerCase().trim();
    if (await User.exists({ email })) {
      return res.status(409).json({ message: 'An account with this email already exists.' });
    }

    user = await User.create({
      firstName: req.body.firstName,
      lastName: req.body.lastName,
      email,
      password: req.body.password,
      phone: req.body.phone,
      gender: req.body.gender || '',
      role: 'Helper',
    });

    const requestedServices = toStringList(req.body.requestedServices).filter((s) => REKHA_SERVICE_TYPES.includes(s));
    const parsedDob = req.body.dateOfBirth ? new Date(req.body.dateOfBirth) : null;
    helper = await Helper.create({
      user: user._id,
      gender: req.body.gender || '',
      dateOfBirth: parsedDob && Number.isFinite(parsedDob.getTime()) ? parsedDob : null,
      locality: req.body.locality || '',
      city: req.body.city || '',
      privateAddress: req.body.privateAddress || '',
      languages: toStringList(req.body.languages),
      skills: toStringList(req.body.skills),
      requestedServices: requestedServices.length ? requestedServices : ['hospital_visit'],
    });
    uploadedDocuments = await uploadHelperDocuments({
      userId: user._id,
      helperId: helper._id,
      files: [
        { documentType: 'Kyc', file: kycFile },
        { documentType: 'PoliceVerification', file: policeFile },
      ],
    });

    helper.documents = uploadedDocuments.documents;
    await helper.save();

    const token = generateToken(user._id);
    const refreshToken = generateRefreshToken(user._id);
    await uploadedDocuments.complete();

    return res.status(201).json({
      message: 'Helper application submitted for Admin review.',
      user: {
        _id: user._id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        role: user.role,
        status: user.status,
      },
      helper: { id: helper._id, helperCode: helper.helperCode, verificationStatus: helper.verificationStatus },
      token,
      refreshToken,
    });
  } catch (error) {
    if (uploadedDocuments?.cleanupJournalId) {
      try {
        await queueCleanupJournal(uploadedDocuments.cleanupJournalId, error);
      } catch (journalError) {
        logger.error('Unable to queue failed Helper registration cleanup', {
          cleanupId: uploadedDocuments.cleanupJournalId,
          error: journalError,
        });
      }
    }
    if (user?._id) {
      const deletions = [User.deleteOne({ _id: user._id })];
      if (helper?._id) deletions.push(Helper.deleteOne({ _id: helper._id }));
      await Promise.allSettled(deletions);
    }
    logger.error('Helper registration failed', { error });
    if (error.code === 11000) {
      return res.status(409).json({ message: 'An account with this email already exists.' });
    }
    const status = /storage is not configured/i.test(error.message) ? 503 : 500;
    return res.status(status).json({
      message: status === 503 ? 'Helper document storage is not available.' : 'Unable to submit Helper application.',
    });
  }
};
