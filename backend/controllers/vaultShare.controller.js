import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import Patient from '../models/Patient.js';
import MedicalRecord from '../models/MedicalRecord.js';
import ShareLink from '../models/ShareLink.js';
import storage from '../adapters/storage/index.js';
import logger from '../utils/logger.js';
import {
  VAULT_SHARE_EXPIRY_HOURS,
  VAULT_SIGNED_URL_TTL_SECONDS,
} from '../constants/vault.js';
import { maskPhone, recordVaultAudit } from '../utils/vaultFileSecurity.js';
import {
  hashCanonicalPhone,
  sendShareOtp as sendVaultShareOtp,
  verifyShareOtp,
} from '../services/vaultShareOtp.service.js';

const SHARE_SESSION_TTL = '10m';

const hashToken = (token) =>
  crypto.createHash('sha256').update(token).digest('hex');

const getActiveShareLink = async (token) => {
  if (typeof token !== 'string' || token.length < 32) return null;

  return ShareLink.findOne({
    tokenHash: hashToken(token),
    revokedAt: null,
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
 * Patient creates a share link for selected records (24h, 7d, or 30d).
 */
export const createShareLink = async (req, res) => {
  try {
    if (req.user?.role !== 'Patient') {
      return res.status(403).json({
        message: 'Only patients can share Vault records.',
      });
    }

    const {
      recordIds,
      expiresInHours = 24,
      maxOpens = 5,
      label = '',
      allowedPhone = '',
      allowDownload = true,
    } = req.body;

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

    if (!VAULT_SHARE_EXPIRY_HOURS.includes(Number(expiresInHours))) {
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

    let allowedPhoneHash = '';
    if (String(allowedPhone || '').trim()) {
      try {
        allowedPhoneHash = hashCanonicalPhone(allowedPhone).phoneHash;
      } catch {
        return res.status(400).json({
          message: 'Enter a valid 10-digit recipient phone number or leave blank.',
        });
      }
    }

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

    const createdLink = await ShareLink.create({
      tokenHash: hashToken(rawToken),
      patient: patient._id,
      recordIds: records.map((record) => record._id),
      expiresAt,
      maxOpens: Number(maxOpens),
      opens: 0,
      label: String(label || '').trim().slice(0, 120),
      allowedPhoneHash,
      allowDownload: Boolean(allowDownload),
    });

    const frontendUrl = (
      process.env.FRONTEND_URL || 'http://localhost:5173'
    ).replace(/\/+$/, '');
    const shareUrl = `${frontendUrl}/s/${rawToken}`;

    await recordVaultAudit({
      req,
      action: 'SHARE_LINK_CREATED',
      targetPatient: patient._id,
      details: `Created OTP share link for ${records.length} Vault record(s) (${expiresInHours}h).`,
      metadata: {
        shareLinkId: createdLink._id,
        recordCount: records.length,
        expiresInHours: Number(expiresInHours),
        recipientLocked: Boolean(allowedPhoneHash),
      },
    });

    return res.status(201).json({
      message: 'Share link created successfully.',
      id: createdLink._id,
      shareUrl,
      expiresAt,
      maxOpens: Number(maxOpens),
      recordCount: records.length,
      recipientLocked: Boolean(allowedPhoneHash),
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
 * GET /api/vault/share-links
 * Patient lists their active & historical share links.
 */
export const listShareLinks = async (req, res) => {
  try {
    const patient = await Patient.findOne({ user: req.user._id }).select('_id');
    if (!patient) {
      return res.status(404).json({ message: 'Patient profile not found.' });
    }

    const links = await ShareLink.find({ patient: patient._id })
      .populate('recordIds', 'title type source')
      .sort({ createdAt: -1 })
      .lean();

    const now = new Date();
    const formatted = links.map((link) => {
      let status = 'active';
      if (link.revokedAt) status = 'revoked';
      else if (new Date(link.expiresAt) <= now) status = 'expired';
      else if (link.opens >= link.maxOpens) status = 'exhausted';

      return {
        _id: link._id,
        label: link.label || '',
        status,
        records: link.recordIds || [],
        recordCount: (link.recordIds || []).length,
        opens: link.opens,
        maxOpens: link.maxOpens,
        remainingOpens: Math.max(0, link.maxOpens - link.opens),
        recipientLocked: Boolean(link.allowedPhoneHash),
        allowDownload: link.allowDownload !== false,
        expiresAt: link.expiresAt,
        revokedAt: link.revokedAt,
        lastOpenedAt: link.lastOpenedAt,
        verifiedPhones: link.verifiedPhones || [],
        createdAt: link.createdAt,
      };
    });

    return res.json({ count: formatted.length, links: formatted });
  } catch (error) {
    logger.error('Vault listShareLinks failed', { userId: req.user?._id, error });
    return res.status(500).json({ message: 'Unable to load share links.' });
  }
};

/**
 * DELETE /api/vault/share-links/:id
 * Patient revokes an active share link immediately.
 */
export const revokeShareLink = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid share link ID.' });
    }
    const patient = await Patient.findOne({ user: req.user._id }).select('_id');
    if (!patient) {
      return res.status(404).json({ message: 'Patient profile not found.' });
    }

    const link = await ShareLink.findOneAndUpdate(
      { _id: req.params.id, patient: patient._id, revokedAt: null },
      { $set: { revokedAt: new Date(), revokedBy: req.user._id } },
      { new: true }
    );
    if (!link) {
      return res.status(404).json({ message: 'Active share link not found.' });
    }

    await recordVaultAudit({
      req,
      action: 'SHARE_LINK_REVOKED',
      targetPatient: patient._id,
      details: 'Patient revoked an active Vault share link.',
      metadata: { shareLinkId: link._id },
    });

    return res.json({ message: 'Share link revoked successfully.' });
  } catch (error) {
    logger.error('Vault revokeShareLink failed', { userId: req.user?._id, error });
    return res.status(500).json({ message: 'Unable to revoke share link.' });
  }
};

/**
 * POST /api/share/:token/otp
 */
export const sendShareOtp = async (req, res) => {
  try {
    const shareLink = await getActiveShareLink(req.params.token);
    if (!shareLink) {
      return res.status(410).json({
        message: 'This share link has expired, been revoked, or reached its open limit.',
      });
    }

    const { phone } = req.body;
    if (typeof phone !== 'string' || !phone.trim()) {
      return res.status(400).json({
        message: 'Receiver phone number is required.',
      });
    }

    if (shareLink.allowedPhoneHash) {
      const { phoneHash } = hashCanonicalPhone(phone);
      if (phoneHash !== shareLink.allowedPhoneHash) {
        return res.status(403).json({
          message: 'This share link is locked to a different recipient phone number.',
        });
      }
    }

    const result = await sendVaultShareOtp(String(shareLink._id), phone);

    return res.status(200).json({
      message: 'OTP sent successfully.',
      expiresIn: result.expiresIn,
      ...(result.devOtp ? { devOtp: result.devOtp } : {}),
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
 */
export const verifyShareOtpForLink = async (req, res) => {
  try {
    const shareLink = await getActiveShareLink(req.params.token);
    if (!shareLink) {
      return res.status(410).json({
        message: 'This share link has expired, been revoked, or reached its open limit.',
      });
    }

    const { phone, otp } = req.body;
    if (typeof phone !== 'string' || !phone.trim()) {
      return res.status(400).json({ message: 'Phone number is required.' });
    }
    if (typeof otp !== 'string') {
      return res.status(400).json({ message: 'OTP is required.' });
    }

    if (shareLink.allowedPhoneHash) {
      const { phoneHash } = hashCanonicalPhone(phone);
      if (phoneHash !== shareLink.allowedPhoneHash) {
        return res.status(403).json({
          message: 'This share link is locked to a different recipient phone number.',
        });
      }
    }

    const verified = await verifyShareOtp(String(shareLink._id), phone, otp);
    const masked = maskPhone(verified.phone);

    await ShareLink.updateOne(
      { _id: shareLink._id },
      { $push: { verifiedPhones: { maskedPhone: masked, verifiedAt: new Date() } } }
    );

    if (!process.env.JWT_SECRET) {
      return res.status(500).json({
        message: 'Sharing is temporarily unavailable.',
      });
    }

    const shareSession = jwt.sign(
      {
        purpose: 'vault-share',
        shareLinkId: String(shareLink._id),
        maskedPhone: masked,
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
 */
export const getSharedRecords = async (req, res) => {
  try {
    const shareLink = await getActiveShareLink(req.params.token);
    if (!shareLink) {
      return res.status(410).json({
        message: 'This share link has expired, been revoked, or reached its open limit.',
      });
    }

    const session = getShareSession(req, shareLink._id);
    if (!session) {
      return res.status(401).json({
        message: 'Phone verification is required.',
      });
    }

    const consumedLink = await ShareLink.findOneAndUpdate(
      {
        _id: shareLink._id,
        revokedAt: null,
        expiresAt: { $gt: new Date() },
        $expr: { $lt: ['$opens', '$maxOpens'] },
      },
      {
        $inc: { opens: 1 },
        $set: { lastOpenedAt: new Date() },
      },
      { new: true }
    );

    if (!consumedLink) {
      return res.status(410).json({
        message: 'This share link has expired, been revoked, or reached its open limit.',
      });
    }

    const records = await MedicalRecord.find({
      _id: { $in: consumedLink.recordIds },
      patient: consumedLink.patient,
      fileKey: { $exists: true, $ne: '' },
    }).select('_id title type source mimeType ocrStatus extractedValues createdAt fileKey');

    if (records.length === 0) {
      return res.status(404).json({
        message: 'Shared records are no longer available.',
      });
    }

    const sharedRecords = await Promise.all(
      records.map(async (record) => ({
        id: record._id,
        title: record.title || record.type,
        type: record.type,
        source: record.source,
        ocrStatus: record.ocrStatus,
        extractedValues: record.extractedValues || {},
        createdAt: record.createdAt,
        downloadUrl: await storage.getUrl(
          record.fileKey,
          VAULT_SIGNED_URL_TTL_SECONDS,
          {
            inline: !consumedLink.allowDownload,
            filename: record.title || `${record.type}-${record._id}`,
            contentType: record.mimeType || undefined,
          }
        ),
        urlExpiresIn: VAULT_SIGNED_URL_TTL_SECONDS,
      }))
    );

    await Promise.all(
      records.map((record) =>
        recordVaultAudit({
          req,
          action: 'SHARE_OPENED',
          actorRole: 'ShareRecipient',
          targetPatient: consumedLink.patient,
          recordId: record._id,
          details: `Verified receiver (${session.maskedPhone || 'OTP'}) accessed shared Vault record.`,
          metadata: {
            shareLinkId: consumedLink._id,
            maskedPhone: session.maskedPhone || '',
          },
        })
      )
    );

    return res.status(200).json({
      message: 'Shared records retrieved successfully.',
      records: sharedRecords,
      allowDownload: consumedLink.allowDownload !== false,
      urlExpiresIn: VAULT_SIGNED_URL_TTL_SECONDS,
      linkExpiresAt: consumedLink.expiresAt,
      remainingOpens: Math.max(0, consumedLink.maxOpens - consumedLink.opens),
    });
  } catch (error) {
    logger.error('Vault getSharedRecords failed', { error });
    return res.status(500).json({
      message: 'Unable to retrieve shared records.',
    });
  }
};

/**
 * GET /api/share/:token/records/:recordId/download
 * Refreshes a 5-minute signed URL during an active OTP session without consuming another open.
 */
export const refreshSharedRecordUrl = async (req, res) => {
  try {
    const shareLink = await ShareLink.findOne({
      tokenHash: hashToken(req.params.token),
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    });
    if (!shareLink) {
      return res.status(410).json({ message: 'Share link is expired or revoked.' });
    }

    const session = getShareSession(req, shareLink._id);
    if (!session) {
      return res.status(401).json({ message: 'Phone verification session expired.' });
    }

    const { recordId } = req.params;
    if (
      !mongoose.isValidObjectId(recordId) ||
      !shareLink.recordIds.some((id) => String(id) === String(recordId))
    ) {
      return res.status(404).json({ message: 'Record is not part of this share link.' });
    }

    const record = await MedicalRecord.findOne({
      _id: recordId,
      patient: shareLink.patient,
      fileKey: { $exists: true, $ne: '' },
    }).lean();
    if (!record) {
      return res.status(404).json({ message: 'Record no longer available.' });
    }

    const downloadUrl = await storage.getUrl(
      record.fileKey,
      VAULT_SIGNED_URL_TTL_SECONDS,
      {
        inline: !shareLink.allowDownload,
        filename: record.title || `${record.type}-${record._id}`,
        contentType: record.mimeType || undefined,
      }
    );

    await recordVaultAudit({
      req,
      action: 'SHARE_FILE_REFRESHED',
      actorRole: 'ShareRecipient',
      targetPatient: shareLink.patient,
      recordId: record._id,
      details: `Verified receiver (${session.maskedPhone || 'OTP'}) refreshed 5-min link.`,
    });

    return res.json({
      downloadUrl,
      expiresIn: VAULT_SIGNED_URL_TTL_SECONDS,
    });
  } catch (error) {
    logger.error('Vault refreshSharedRecordUrl failed', { error });
    return res.status(500).json({ message: 'Unable to refresh download URL.' });
  }
};
