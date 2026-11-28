import eventBus from '../utils/eventBus.js';
import {
  assertValidConsentType,
  ConsentServiceError,
  getActiveConsentVersion,
  listConsentsForPatient,
  recordConsent,
  withdrawConsent,
} from '../services/consent.service.js';

const ALLOWED_CREATE_FIELDS = new Set(['type', 'granted', 'version']);

/**
 * GET /api/consents/versions?type=<type>
 * Returns the active bilingual (EN/HI) legal wording for a consent type.
 */
export const getConsentVersionHandler = async (req, res, next) => {
  try {
    const { type } = req.query;
    assertValidConsentType(type);

    const activeVersion = await getActiveConsentVersion(type);
    return res.status(200).json({
      type: activeVersion.type,
      version: activeVersion.version,
      textEn: activeVersion.textEn,
      textHi: activeVersion.textHi,
      guardianTextEn: activeVersion.guardianTextEn,
      guardianTextHi: activeVersion.guardianTextHi,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * GET /api/consents
 * Lists all active consent types and their status for `req.patient` (self or X-Acting-For).
 */
export const listConsentsHandler = async (req, res, next) => {
  try {
    const consents = await listConsentsForPatient(req.patient._id);
    return res.status(200).json({
      patientId: String(req.patient._id),
      onBehalf: !req.actingForSelf,
      consents,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * POST /api/consents
 * Appends an immutable Consent receipt. Rejects unknown body fields (including
 * client-supplied `patient`, `grantedBy`, or `onBehalf`) with 400 Bad Request.
 */
export const recordConsentHandler = async (req, res, next) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      throw new ConsentServiceError(400, 'INVALID_PAYLOAD', 'Request body must be a JSON object');
    }

    // Strict allow-list check: reject unknown fields before any DB query.
    const unknownFields = Object.keys(req.body).filter((key) => !ALLOWED_CREATE_FIELDS.has(key));
    if (unknownFields.length > 0) {
      throw new ConsentServiceError(
        400,
        'UNKNOWN_FIELDS',
        `Unsupported fields: ${unknownFields.join(', ')}`
      );
    }

    const { type, granted, version } = req.body;
    assertValidConsentType(type);

    if (typeof granted !== 'boolean') {
      throw new ConsentServiceError(400, 'INVALID_GRANTED_FLAG', '`granted` must be a boolean');
    }

    if (version !== undefined && (!Number.isInteger(version) || version < 1)) {
      throw new ConsentServiceError(400, 'INVALID_VERSION', '`version` must be a positive integer');
    }

    // Server-side identity & attribution: never trust client-supplied values.
    const patientId = req.patient._id;
    const selfPatientId = req.actorPatient?._id || req.patient._id;
    const onBehalf = String(patientId) !== String(selfPatientId);

    const receipt = await recordConsent({
      patientId,
      grantedByUserId: req.user._id,
      onBehalf,
      type,
      granted,
      version,
      ip: req.ip,
      requestId: req.id,
    });

    return res.status(201).json({
      consent: {
        id: String(receipt._id),
        patient: String(receipt.patient),
        type: receipt.type,
        version: receipt.version,
        granted: receipt.granted,
        grantedBy: String(receipt.grantedBy),
        onBehalf: receipt.onBehalf,
        at: receipt.at,
        withdrawnAt: receipt.withdrawnAt,
      },
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * POST /api/consents/:type/withdraw
 * Sets `withdrawnAt` on the active Consent receipt (preserving historical proof)
 * and emits `consent.withdrawn` on the domain event bus after DB persistence.
 */
export const withdrawConsentHandler = async (req, res, next) => {
  try {
    const { type } = req.params;
    assertValidConsentType(type);

    const updated = await withdrawConsent({
      patientId: req.patient._id,
      withdrawnByUserId: req.user._id,
      type,
      ip: req.ip,
      requestId: req.id,
    });

    // Emit only after MongoDB has persisted `withdrawnAt`.
    eventBus.emit('consent.withdrawn', {
      patientId: String(req.patient._id),
      type,
      version: updated.version,
      withdrawnBy: String(req.user._id),
      withdrawnAt: updated.withdrawnAt,
    });

    return res.status(200).json({
      message: 'Consent withdrawn successfully',
      consent: {
        id: String(updated._id),
        patient: String(updated.patient),
        type: updated.type,
        version: updated.version,
        status: 'withdrawn',
        withdrawnAt: updated.withdrawnAt,
      },
    });
  } catch (error) {
    return next(error);
  }
};
