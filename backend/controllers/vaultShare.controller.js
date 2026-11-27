
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';

import mongoose from 'mongoose';
import Patient from '../models/Patient.js';
import MedicalRecord from '../models/MedicalRecord.js';
import ShareLink from '../models/ShareLink.js';
import AuditLog from '../models/AuditLog.js';
import storage from '../adapters/storage/index.js';
import logger from '../utils/logger.js';

import {
  sendShareOtp as sendVaultShareOtp,
  verifyShareOtp,
} from '../services/vaultShareOtp.service.js';

const ALLOWED_EXPIRY_HOURS = [24, 24 * 7, 24 * 30];
const SHARE_SESSION_TTL = '10m';
const SIGNED_URL_TTL = 300;

const hashToken = (token) =>
  crypto.createHash('sha256').update(token).digest('hex');

const getActiveShareLink = async (token) => {
  if (typeof token !== 'string' || token.length < 32) return null;

  return ShareLink.findOne({
    tokenHash: hashToken(token),
    expiresAt: { $gt: new Date() },
    $expr: { $lt: ['$opens', '$maxOpens'] },
  });
};

const getShareSession = (req, shareLinkId) => {
  const authorization = req.headers.authorization || '';

  if (!authorization.startsWith('Bearer ')) return null;

  try {
    const payload = jwt.verify(
      authorization.slice(7),
      process.env.JWT_SECRET,
      {
        algorithms: ['HS256'],
        issuer: 'oeja-vault-share',
        audience: 'oeja-share',
      }
    );

    if (
      payload.purpose !== 'vault-share' ||
      payload.shareLinkId !== String(shareLinkId)
    ) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
};

/**
 * POST /api/vault/share-links
 * Patient creates a share link for selected records.
 */
export const createShareLink = async (req, res) => {
  try {
    if (req.user?.role !== 'Patient') {
      return res.status(403).json({
        message: 'Only patients can share Vault records.',
      });
    }

    const { recordIds, expiresInHours = 24, maxOpens = 5 } = req.body;

    if (
      !Array.isArray(recordIds) ||
      recordIds.length === 0 ||
      recordIds.length > 20 ||
      !recordIds.every((id) => mongoose.isValidObjectId(id)) ||
      new Set(recordIds.map(String)).size !== recordIds.length
    ) {
      return res.status(400).json({
        message: 'Provide between 1 and 20 unique valid record IDs.',
      });
    }

    if (!ALLOWED_EXPIRY_HOURS.includes(Number(expiresInHours))) {
      return res.status(400).json({
        message: 'Expiry must be 24 hours, 7 days, or 30 days.',
      });
    }

    if (
      !Number.isInteger(Number(maxOpens)) ||
      Number(maxOpens) < 1 ||
      Number(maxOpens) > 20
    ) {
      return res.status(400).json({
        message: 'maxOpens must be between 1 and 20.',
      });
    }

    if (!process.env.JWT_SECRET) {
      logger.error('JWT_SECRET is missing for Vault share sessions');
      return res.status(500).json({
        message: 'Sharing is temporarily unavailable.',
      });
    }

    const patient = await Patient.findOne({ user: req.user._id });

    if (!patient) {
      return res.status(404).json({
        message: 'Patient profile not found.',
      });
    }

    // Only records owned by this patient and backed by a stored file
    // can be shared.
    const records = await MedicalRecord.find({
      _id: { $in: recordIds },
      patient: patient._id,
      fileKey: { $exists: true, $ne: '' },
    }).select('_id');

    if (records.length !== recordIds.length) {
      return res.status(404).json({
        message: 'One or more records were not found in your Vault.',
      });
    }

    const rawToken = crypto.randomBytes(32).toString('base64url');
    const expiresAt = new Date(
      Date.now() + Number(expiresInHours) * 60 * 60 * 1000
    );

    await ShareLink.create({
      tokenHash: hashToken(rawToken),
      patient: patient._id,
      recordIds: records.map((record) => record._id),
      expiresAt,
      maxOpens: Number(maxOpens),
      opens: 0,
    });

    const frontendUrl = (
      process.env.FRONTEND_URL || 'http://localhost:5173'
    ).replace(/\/+$/, '');

    const shareUrl = `${frontendUrl}/s/${rawToken}`;

    await AuditLog.create({
      action: 'SHARE_LINK_CREATED',
      performedBy: req.user._id,
      targetPatient: patient._id,
      details: `Created a share link for ${records.length} Vault record(s).`,
    });

    return res.status(201).json({
      message: 'Share link created successfully.',
      shareUrl,
      expiresAt,
      maxOpens: Number(maxOpens),
      recordCount: records.length,
    });
  } catch (error) {
    logger.error('Vault createShareLink failed', {
      userId: req.user?._id,
      error,
    });

    return res.status(500).json({
      message: 'Unable to create share link.',
    });
  }
};

/**
 * POST /api/share/:token/otp
 * Receiver requests an OTP on their phone.
 */
export const sendShareOtp = async (req, res) => {
  try {
    const shareLink = await getActiveShareLink(req.params.token);

    if (!shareLink) {
      return res.status(410).json({
        message: 'This share link has expired or reached its open limit.',
      });
    }

    const { phone } = req.body;

    if (typeof phone !== 'string' || !phone.trim()) {
      return res.status(400).json({
        message: 'Receiver phone number is required.',
      });
    }

    const result = await sendVaultShareOtp(
      String(shareLink._id),
      phone
    );

    return res.status(200).json({
      message: 'OTP sent successfully.',
      expiresIn: result.expiresIn,
    });
  } catch (error) {
    logger.warn('Vault share OTP send failed', {
      error: error.message,
    });

    return res.status(error.status || 400).json({
      message: error.message || 'Unable to send OTP.',
    });
  }
};

/**
 * POST /api/share/:token/verify
 * Receiver verifies OTP and receives a short-lived share session.
 */
export const verifyShareOtpForLink = async (req, res) => {
  try {
    const shareLink = await getActiveShareLink(req.params.token);

    if (!shareLink) {
      return res.status(410).json({
        message: 'This share link has expired or reached its open limit.',
      });
    }

    const { phone, otp } = req.body;

    if (typeof phone !== 'string' || !phone.trim()) {
      return res.status(400).json({
        message: 'Phone number is required.',
      });
    }

    if (typeof otp !== 'string') {
      return res.status(400).json({
        message: 'OTP is required.',
      });
    }

    await verifyShareOtp(String(shareLink._id), phone, otp);

    if (!process.env.JWT_SECRET) {
      return res.status(500).json({
        message: 'Sharing is temporarily unavailable.',
      });
    }

    const shareSession = jwt.sign(
      {
        purpose: 'vault-share',
        shareLinkId: String(shareLink._id),
      },
      process.env.JWT_SECRET,
      {
        algorithm: 'HS256',
        expiresIn: SHARE_SESSION_TTL,
        issuer: 'oeja-vault-share',
        audience: 'oeja-share',
      }
    );

    return res.status(200).json({
      message: 'Phone verified successfully.',
      shareSession,
      expiresIn: 600,
    });
  } catch (error) {
    logger.warn('Vault share OTP verification failed', {
      error: error.message,
    });

    return res.status(error.status || 400).json({
      message: error.message || 'OTP verification failed.',
    });
  }
};

/**
 * GET /api/share/:token/records
 * Receiver retrieves shared records after OTP verification.
 */
export const getSharedRecords = async (req, res) => {
  try {
    const shareLink = await getActiveShareLink(req.params.token);

    if (!shareLink) {
      return res.status(410).json({
        message: 'This share link has expired or reached its open limit.',
      });
    }

    const session = getShareSession(req, shareLink._id);

    if (!session) {
      return res.status(401).json({
        message: 'Phone verification is required.',
      });
    }

    // Atomically consume one open. Concurrent requests cannot exceed
    // the configured maximum.
    const consumedLink = await ShareLink.findOneAndUpdate(
      {
        _id: shareLink._id,
        expiresAt: { $gt: new Date() },
        $expr: { $lt: ['$opens', '$maxOpens'] },
      },
      {
        $inc: { opens: 1 },
      },
      { new: true }
    );

    if (!consumedLink) {
      return res.status(410).json({
        message: 'This share link has expired or reached its open limit.',
      });
    }

    const records = await MedicalRecord.find({
      _id: { $in: consumedLink.recordIds },
      patient: consumedLink.patient,
      fileKey: { $exists: true, $ne: '' },
    }).select('_id type source createdAt fileKey');

    if (records.length !== consumedLink.recordIds.length) {
      return res.status(404).json({
        message: 'One or more shared records are no longer available.',
      });
    }

    const sharedRecords = await Promise.all(
      records.map(async (record) => ({
        id: record._id,
        type: record.type,
        source: record.source,
        createdAt: record.createdAt,
        downloadUrl: await storage.getUrl(
          record.fileKey,
          SIGNED_URL_TTL
        ),
        urlExpiresIn: SIGNED_URL_TTL,
      }))
    );

    // Audit each record that was opened.
    await AuditLog.insertMany(
      records.map((record) => ({
        action: 'SHARE_OPENED',
        targetPatient: consumedLink.patient,
        recordId: record._id,
        details: 'A receiver accessed a shared Vault record after OTP verification.',
      }))
    );

    return res.status(200).json({
      message: 'Shared records retrieved successfully.',
      records: sharedRecords,
      urlExpiresIn: SIGNED_URL_TTL,
      linkExpiresAt: consumedLink.expiresAt,
      remainingOpens: Math.max(
        0,
        consumedLink.maxOpens - consumedLink.opens
      ),
    });
  } catch (error) {
    logger.error('Vault getSharedRecords failed', {
      error,
    });

    return res.status(500).json({
      message: 'Unable to retrieve shared records.',
    });
  }
};
