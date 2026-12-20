import { notifyRemoved } from '../sockets/index.js';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import AdmZip from 'adm-zip';
import Patient from '../models/Patient.js';
import UploadIntent from '../models/UploadIntent.js';
import MedicalRecord from '../models/MedicalRecord.js';
import Prescription from '../models/Prescription.js';
import FamilySubscription from '../models/FamilySubscription.js';
import storage from '../adapters/storage/index.js';
import logger from '../utils/logger.js';
import { documentFilename, sendRecordDocument } from '../utils/recordDocument.js';
import {
  ABDM_FHIR_MAP,
  VAULT_ALLOWED_MIME_TYPES,
  VAULT_FAMILY_PLANS,
  VAULT_MAX_FILE_SIZE_BYTES,
  VAULT_RECORD_SOURCES,
  VAULT_RECORD_TYPES,
  VAULT_SIGNED_URL_TTL_SECONDS,
  VAULT_UPLOAD_INTENT_TTL_MS,
} from '../constants/vault.js';
import {
  computeFileSha256,
  recordVaultAudit,
  verifyMagicBytes,
} from '../utils/vaultFileSecurity.js';
import {
  canUserViewPatientVault,
  getAuthorizedPatientIds,
} from '../services/patientFamilyAccess.service.js';
import {
  getVaultConsentsState,
  hasActiveVaultConsent,
  setVaultConsent,
} from '../services/vaultConsent.service.js';
import {
  createFamilyPlanOrder,
  getPatientVaultPlanStatus,
  verifyAndActivateFamilyPlan,
} from '../services/vaultPlan.service.js';
import {
  classifyLabFlag,
  enqueueLabOcr,
  getPatientLabTrends,
  runLocalLabOcrForRecord,
} from '../services/vaultOcr.service.js';

let abdmM2Registrar = null;
export const setVaultControllerAbdmM2Hook = (fn) => {
  abdmM2Registrar = typeof fn === 'function' ? fn : null;
};

/**
 * Resolves the target Patient document that the logged-in user is allowed to view.
 * Allows either the patient's own Vault OR a family member's Vault where canView === true.
 */
const resolveReadablePatient = async (req) => {
  const ownPatient = await Patient.findOne({ user: req.user._id }).populate(
    'user',
    'firstName lastName email'
  );
  if (!ownPatient) {
    return { errorStatus: 404, errorMessage: 'Patient profile not found.' };
  }

  const requestedPatientId = req.query.patientId || req.body?.patientId;
  if (!requestedPatientId || String(requestedPatientId) === String(ownPatient._id)) {
    return { patient: ownPatient, isFamilyView: false, ownPatient };
  }

  if (!mongoose.isValidObjectId(requestedPatientId)) {
    return { errorStatus: 400, errorMessage: 'Invalid patientId.' };
  }

  const allowed = await canUserViewPatientVault({
    userId: req.user._id,
    targetPatientId: requestedPatientId,
  });
  if (!allowed) {
    return {
      errorStatus: 403,
      errorMessage: 'You do not have family can_view permission for this Vault.',
    };
  }

  const targetPatient = await Patient.findById(requestedPatientId).populate(
    'user',
    'firstName lastName email'
  );
  if (!targetPatient) {
    return { errorStatus: 404, errorMessage: 'Target patient profile not found.' };
  }

  return { patient: targetPatient, isFamilyView: true, ownPatient };
};

// ─────────────────────────────────────────────────────────────────────────────
// Local Signed Object Storage Handlers (Active in local dev/testing mode)
// ─────────────────────────────────────────────────────────────────────────────
export const handleLocalObjectPut = async (req, res) => {
  try {
    const payload = storage.localAdapter.verifySignedToken(
      req.params.token,
      'vault-local-put'
    );
    const bodyBuffer = Buffer.isBuffer(req.body)
      ? req.body
      : Buffer.from(req.body || '');

    if (!bodyBuffer.length || bodyBuffer.length > VAULT_MAX_FILE_SIZE_BYTES) {
      return res.status(400).json({ message: 'Invalid upload file size.' });
    }

    const declaredType = (req.headers['content-type'] || payload.contentType || '')
      .split(';')[0]
      .trim();
    if (payload.contentType && declaredType && declaredType !== payload.contentType) {
      return res.status(400).json({ message: 'Content-Type mismatch.' });
    }

    await storage.localAdapter.putObject(
      payload.key,
      bodyBuffer,
      payload.contentType || declaredType
    );

    return res.status(200).json({ ok: true });
  } catch (error) {
    return res.status(403).json({ message: 'Invalid or expired signed upload URL.' });
  }
};

export const handleLocalObjectGet = async (req, res) => {
  try {
    const payload = storage.localAdapter.verifySignedToken(
      req.params.token,
      'vault-local-get'
    );
    const { buffer, contentType } = await storage.localAdapter.getObjectBuffer(payload.key);
    const disposition = payload.inline ? 'inline' : 'attachment';
    const safeName = String(payload.filename || 'vault-record')
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 180);

    res.setHeader('Content-Type', contentType || 'application/octet-stream');
    res.setHeader('Content-Disposition', `${disposition}; filename="${safeName}"`);
    res.setHeader('Cache-Control', 'no-store, private, max-age=0');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.status(200).send(buffer);
  } catch {
    return res.status(403).json({
      message: 'This 5-minute private Vault link has expired or is invalid.',
    });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// Core Vault Record Operations
// ─────────────────────────────────────────────────────────────────────────────
export const createUploadUrl = async (req, res) => {
  let uploadIntent;

  try {
    if (req.user?.role !== 'Patient') {
      return res.status(403).json({
        message: 'Only patients can upload Vault records.',
      });
    }

    const { contentType, fileSize, filename } = req.body;
    if (!VAULT_ALLOWED_MIME_TYPES[contentType]) {
      return res.status(400).json({
        message: 'Only PDF, JPEG and PNG files are allowed.',
      });
    }

    if (
      fileSize !== undefined &&
      (!Number.isFinite(Number(fileSize)) ||
        Number(fileSize) <= 0 ||
        Number(fileSize) > VAULT_MAX_FILE_SIZE_BYTES)
    ) {
      return res.status(400).json({
        message: `File size must not exceed ${Math.round(VAULT_MAX_FILE_SIZE_BYTES / (1024 * 1024))} MB.`,
      });
    }

    const patient = await Patient.findOne({ user: req.user._id });
    if (!patient) {
      return res.status(404).json({ message: 'Patient profile not found.' });
    }

    const originalFilename = filename ? documentFilename(filename, contentType) : '';
    const extension = originalFilename.split('.').pop() || VAULT_ALLOWED_MIME_TYPES[contentType];
    const fileKey = `patients/${patient._id}/upload/${randomUUID()}.${extension}`;
    const intentExpiresAt = new Date(Date.now() + VAULT_UPLOAD_INTENT_TTL_MS);

    uploadIntent = await UploadIntent.create({
      patient: patient._id,
      createdBy: req.user._id,
      fileKey,
      contentType,
      originalFilename,
      status: 'pending',
      expiresAt: intentExpiresAt,
    });

    const uploadUrl = await storage.putUrl(
      fileKey,
      contentType,
      VAULT_SIGNED_URL_TTL_SECONDS
    );

    return res.status(200).json({
      message: 'Upload URL generated successfully.',
      uploadUrl,
      fileKey,
      storageBackend: storage.backendName,
      expiresIn: VAULT_SIGNED_URL_TTL_SECONDS,
      intentId: uploadIntent._id,
      requiredHeaders: {
        'Content-Type': contentType,
      },
    });
  } catch (error) {
    if (uploadIntent) {
      await UploadIntent.deleteOne({ _id: uploadIntent._id }).catch(() => {});
    }

    logger.error('Vault createUploadUrl failed', {
      userId: req.user?._id,
      error,
    });

    return res.status(500).json({
      message: 'Unable to generate upload URL.',
    });
  }
};

export const createRecord = async (req, res) => {
  let createdRecord;

  try {
    if (req.user?.role !== 'Patient') {
      return res.status(403).json({
        message: 'Only patients can create Vault records.',
      });
    }

    const { intentId, type, title = '', notes = '', tags = [] } = req.body;

    if (!intentId || !type) {
      return res.status(400).json({
        message: 'intentId and type are required.',
      });
    }

    if (!VAULT_RECORD_TYPES.includes(type)) {
      return res.status(400).json({
        message: 'Invalid record type.',
      });
    }

    const patient = await Patient.findOne({ user: req.user._id });
    if (!patient) {
      return res.status(404).json({ message: 'Patient profile not found.' });
    }

    const intent = await UploadIntent.findOne({
      _id: intentId,
      patient: patient._id,
      createdBy: req.user._id,
    });

    if (!intent) {
      return res.status(404).json({ message: 'Upload intent not found.' });
    }
    if (intent.status !== 'pending') {
      return res.status(409).json({ message: 'This upload has already been used.' });
    }
    if (intent.expiresAt <= new Date()) {
      return res.status(410).json({ message: 'Upload intent has expired.' });
    }
    if (!intent.fileKey.startsWith(`patients/${patient._id}/`)) {
      return res.status(403).json({ message: 'Invalid file ownership.' });
    }

    const file = await storage.headObject(intent.fileKey);
    if (!file) {
      return res.status(400).json({ message: 'File has not been uploaded to storage.' });
    }

    if (file.contentLength > VAULT_MAX_FILE_SIZE_BYTES) {
      await storage.deleteObject(intent.fileKey).catch(() => {});
      return res.status(400).json({
        message: `Uploaded file exceeds the ${Math.round(VAULT_MAX_FILE_SIZE_BYTES / (1024 * 1024))} MB limit.`,
      });
    }

    if (file.contentType !== intent.contentType) {
      return res.status(400).json({
        message: 'Uploaded file type does not match the requested type.',
      });
    }

    // Read file bytes to verify real magic-byte signature and compute SHA-256 hash
    const { buffer } = await storage.getObjectBuffer(intent.fileKey, {
      maxBytes: VAULT_MAX_FILE_SIZE_BYTES,
    });
    const magic = verifyMagicBytes(buffer, intent.contentType);
    if (!magic.valid) {
      await storage.deleteObject(intent.fileKey).catch(() => {});
      return res.status(400).json({ message: magic.reason });
    }

    const fileHash = computeFileSha256(buffer);
    const existingDuplicate = await MedicalRecord.findOne({
      patient: patient._id,
      fileHash,
      fileKey: { $exists: true, $ne: '' },
    })
      .select('_id title createdAt')
      .lean();

    const abhaMapping = ABDM_FHIR_MAP.upload;
    const isLab = type === 'Lab';

    createdRecord = await MedicalRecord.create({
      patient: patient._id,
      type,
      source: 'upload',
      recordType:
        type === 'Prescription'
          ? 'Prescription'
          : type === 'Lab'
            ? 'Lab Result'
            : 'Uploaded Document',
      title: String(title || `${type} Document`).trim().slice(0, 200),
      notes: String(notes || '').trim().slice(0, 1000),
      tags: Array.isArray(tags)
        ? tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 10)
        : [],
      fileKey: intent.fileKey,
      mimeType: intent.contentType,
      originalFilename: intent.originalFilename,
      fileSize: buffer.length,
      fileHash,
      storageBackend: storage.backendName,
      uploadedBy: req.user._id,
      ocrStatus: isLab ? 'pending' : 'none',
      extractedValues: {},
      abhaSync: {
        status: 'private',
        hiType: abhaMapping.hiType,
        fhirResourceType: abhaMapping.fhirResourceType,
      },
    });

    const updatedIntent = await UploadIntent.updateOne(
      {
        _id: intent._id,
        status: 'pending',
        expiresAt: { $gt: new Date() },
      },
      { $set: { status: 'attached' } }
    );

    if (updatedIntent.modifiedCount !== 1) {
      await MedicalRecord.deleteOne({ _id: createdRecord._id });
      createdRecord = null;
      return res.status(409).json({
        message: 'Upload intent is no longer available.',
      });
    }

    await recordVaultAudit({
      req,
      action: 'VAULT_RECORD_UPLOADED',
      targetPatient: patient._id,
      recordId: createdRecord._id,
      details: `Patient uploaded ${type} record (${createdRecord.title}).`,
      metadata: { type, source: 'upload', fileSize: buffer.length },
    });

    if (isLab) {
      enqueueLabOcr(createdRecord._id);
    }

    // Auto-register with ABDM M2 if verified & consented
    if (abdmM2Registrar && patient.abhaVerified) {
      const allowedTypes = patient.abhaAutoShareTypes || ['Report', 'Prescription', 'Lab', 'Discharge'];
      if (allowedTypes.includes(type)) {
        const canShare = await hasActiveVaultConsent(patient.user, 'abha_share').catch(() => false);
        if (canShare) {
          abdmM2Registrar({ patient, record: createdRecord }).catch((err) => {
            logger.warn('ABDM M2 auto-registration skipped', { error: err.message });
          });
        }
      }
    }

    return res.status(201).json({
      message: 'Vault record saved successfully.',
      record: {
        _id: createdRecord._id,
        title: createdRecord.title,
        type: createdRecord.type,
        source: createdRecord.source,
        mimeType: createdRecord.mimeType,
        fileSize: createdRecord.fileSize,
        tags: createdRecord.tags,
        ocrStatus: createdRecord.ocrStatus,
        abhaSync: createdRecord.abhaSync,
        createdAt: createdRecord.createdAt,
      },
      duplicateWarning: existingDuplicate
        ? {
            existingRecordId: existingDuplicate._id,
            existingTitle: existingDuplicate.title,
            uploadedAt: existingDuplicate.createdAt,
          }
        : null,
    });
  } catch (error) {
    if (createdRecord) {
      await MedicalRecord.deleteOne({ _id: createdRecord._id }).catch(() => {});
    }

    logger.error('Vault createRecord failed', {
      userId: req.user?._id,
      error,
    });

    return res.status(500).json({
      message: 'Unable to save Vault record.',
    });
  }
};

export const getPatientRecords = async (req, res) => {
  try {
    if (req.user?.role !== 'Patient') {
      return res.status(403).json({
        message: 'Only patients can access Vault records.',
      });
    }

    const resolved = await resolveReadablePatient(req);
    if (resolved.errorStatus) {
      return res.status(resolved.errorStatus).json({ message: resolved.errorMessage });
    }

    const { patient, isFamilyView } = resolved;
    const filter = {
      patient: patient._id,
      fileKey: { $exists: true, $ne: '' },
    };

    if (req.query.type && VAULT_RECORD_TYPES.includes(req.query.type)) {
      filter.type = req.query.type;
    }
    if (req.query.source && VAULT_RECORD_SOURCES.includes(req.query.source)) {
      filter.source = req.query.source;
    }
    if (req.query.q && String(req.query.q).trim()) {
      const safeRegex = new RegExp(
        String(req.query.q)
          .trim()
          .replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
        'i'
      );
      filter.$or = [{ title: safeRegex }, { notes: safeRegex }, { tags: safeRegex }];
    }

    const records = await MedicalRecord.find(filter)
      .select(
        '_id title notes type source originalFilename mimeType fileSize tags ocrStatus ocrError ocrProcessedAt extractedValues abhaSync createdAt updatedAt'
      )
      .sort({ createdAt: -1 })
      .lean();

    if (isFamilyView) {
      await recordVaultAudit({
        req,
        action: 'FAMILY_VAULT_LIST_VIEWED',
        actorRole: 'FamilyMember',
        targetPatient: patient._id,
        details: `Family member with can_view viewed ${records.length} Vault record(s).`,
      });
    }

    return res.status(200).json({
      message: 'Vault records fetched successfully.',
      patientId: patient._id,
      isFamilyView,
      count: records.length,
      records,
    });
  } catch (error) {
    logger.error('Vault getPatientRecords failed', {
      userId: req.user?._id,
      error,
    });
    return res.status(500).json({ message: 'Unable to fetch Vault records.' });
  }
};

const readRecordDocument = async (req, res, preview = false) => {
  try {
    if (req.user?.role !== 'Patient') {
      return res.status(403).json({
        message: 'Only patients can download Vault records.',
      });
    }

    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid record ID.' });
    }

    const resolved = await resolveReadablePatient(req);
    if (resolved.errorStatus) {
      return res.status(resolved.errorStatus).json({ message: resolved.errorMessage });
    }

    const { patient, isFamilyView } = resolved;

    const record = await MedicalRecord.findOne({
      _id: id,
      patient: patient._id,
      fileKey: { $exists: true, $ne: '' },
    });

    if (!record) {
      return res.status(404).json({ message: 'Vault record not found.' });
    }

    const inline = preview || req.query.inline === 'true';
    const filename = documentFilename(record.originalFilename || record.title || `${record.type}-${record._id}`, record.mimeType);
    const downloadUrl = preview ? null : await storage.getUrl(
      record.fileKey,
      VAULT_SIGNED_URL_TTL_SECONDS,
      { inline, filename, contentType: record.mimeType || undefined }
    );

    await recordVaultAudit({
      req,
      action: isFamilyView ? 'FAMILY_RECORD_READ' : 'VAULT_RECORD_DOWNLOADED',
      actorRole: isFamilyView ? 'FamilyMember' : 'Patient',
      targetPatient: patient._id,
      recordId: record._id,
      details: isFamilyView
        ? `Family member opened Vault ${record.type} record.`
        : `Patient generated 5-min link for ${record.type} record.`,
      metadata: { inline, expiresIn: VAULT_SIGNED_URL_TTL_SECONDS },
    });

    if (preview) {
      const { buffer } = await storage.getObjectBuffer(record.fileKey);
      return sendRecordDocument(res, buffer, filename);
    }

    return res.status(200).json({
      message: 'Download URL generated successfully.',
      downloadUrl,
      expiresIn: VAULT_SIGNED_URL_TTL_SECONDS,
    });
  } catch (error) {
    logger.error('Vault downloadRecord failed', {
      userId: req.user?._id,
      recordId: req.params.id,
      error,
    });
    return res.status(500).json({ message: 'Unable to generate download URL.' });
  }
};

export const downloadRecord = (req, res) => readRecordDocument(req, res);
export const previewRecord = (req, res) => readRecordDocument(req, res, true);

export const deleteRecord = async (req, res) => {
  try {
    if (req.user?.role !== 'Patient') {
      return res.status(403).json({
        message: 'Only patients can delete Vault records.',
      });
    }

    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid record ID.' });
    }

    const patient = await Patient.findOne({ user: req.user._id });
    if (!patient) {
      return res.status(404).json({ message: 'Patient profile not found.' });
    }

    const record = await MedicalRecord.findOne({
      _id: id,
      patient: patient._id,
      fileKey: { $exists: true, $ne: '' },
    });

    if (!record) {
      return res.status(404).json({ message: 'Vault record not found.' });
    }

    await recordVaultAudit({
      req,
      action: 'VAULT_RECORD_DELETED',
      targetPatient: patient._id,
      recordId: record._id,
      details: `Patient deleted Vault ${record.type} record (${record.title || record._id}).`,
      metadata: { type: record.type, source: record.source },
    });

    await storage.deleteObject(record.fileKey).catch((err) => {
      logger.warn('Vault storage delete warning', { recordId: record._id, error: err.message });
    });

    await MedicalRecord.deleteOne({
      _id: record._id,
      patient: patient._id,
    });

    notifyRemoved('MedicalRecord', record);
    return res.status(200).json({ message: 'Vault record deleted successfully.' });
  } catch (error) {
    logger.error('Vault deleteRecord failed', {
      userId: req.user?._id,
      recordId: req.params.id,
      error,
    });
    return res.status(500).json({ message: 'Unable to delete Vault record.' });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// Lab OCR & Trends Endpoints
// ─────────────────────────────────────────────────────────────────────────────
export const triggerRecordOcr = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid record ID.' });
    }
    const patient = await Patient.findOne({ user: req.user._id });
    if (!patient) return res.status(404).json({ message: 'Patient profile not found.' });

    const record = await MedicalRecord.findOne({
      _id: id,
      patient: patient._id,
      fileKey: { $exists: true, $ne: '' },
    });
    if (!record) return res.status(404).json({ message: 'Vault record not found.' });

    const extractedValues = await runLocalLabOcrForRecord(record._id);
    const updated = await MedicalRecord.findById(record._id)
      .select('_id ocrStatus ocrError ocrProcessedAt extractedValues')
      .lean();

    return res.json({
      message: 'Local OCR processing completed.',
      record: updated,
      extractedValues,
    });
  } catch (error) {
    logger.error('Vault triggerRecordOcr failed', { error });
    return res.status(500).json({ message: 'Unable to process Lab OCR.' });
  }
};

export const updateRecordExtractedValues = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid record ID.' });
    }
    const patient = await Patient.findOne({ user: req.user._id });
    if (!patient) return res.status(404).json({ message: 'Patient profile not found.' });

    const record = await MedicalRecord.findOne({ _id: id, patient: patient._id });
    if (!record) return res.status(404).json({ message: 'Vault record not found.' });

    const { values = [], panelName } = req.body;
    if (!Array.isArray(values)) {
      return res.status(400).json({ message: 'values must be an array.' });
    }

    const normalized = values.slice(0, 50).map((item) => {
      const numericValue = Number(item.value);
      const refLow = item.refLow !== undefined && item.refLow !== '' ? Number(item.refLow) : undefined;
      const refHigh = item.refHigh !== undefined && item.refHigh !== '' ? Number(item.refHigh) : undefined;
      return {
        key: String(item.key || item.name || 'custom').toLowerCase().replace(/[^a-z0-9]+/g, '_'),
        name: String(item.name || 'Lab Parameter').slice(0, 80),
        panel: String(item.panel || panelName || 'Custom').slice(0, 60),
        value: String(item.value ?? '').slice(0, 40),
        numericValue: Number.isFinite(numericValue) ? numericValue : null,
        unit: String(item.unit || '').slice(0, 30),
        refLow: Number.isFinite(refLow) ? refLow : null,
        refHigh: Number.isFinite(refHigh) ? refHigh : null,
        referenceRange: String(item.referenceRange || '').slice(0, 60),
        flag:
          item.flag ||
          (Number.isFinite(numericValue) ? classifyLabFlag(numericValue, refLow, refHigh) : 'unknown'),
      };
    });

    const abnormalCount = normalized.filter((v) => v.flag === 'high' || v.flag === 'low').length;
    record.extractedValues = {
      ...(record.extractedValues || {}),
      engine: 'patient-verified',
      panelName: panelName || record.extractedValues?.panelName || 'Lab Report',
      values: normalized,
      abnormalCount,
      summary: `${normalized.length} lab parameter(s) saved${abnormalCount ? ` (${abnormalCount} outside range)` : ''}.`,
    };
    record.ocrStatus = 'completed';
    record.ocrProcessedAt = new Date();
    await record.save();

    return res.json({
      message: 'Lab values updated.',
      extractedValues: record.extractedValues,
    });
  } catch (error) {
    logger.error('Vault updateRecordExtractedValues failed', { error });
    return res.status(500).json({ message: 'Unable to update extracted lab values.' });
  }
};

export const getVaultLabTrends = async (req, res) => {
  try {
    const resolved = await resolveReadablePatient(req);
    if (resolved.errorStatus) {
      return res.status(resolved.errorStatus).json({ message: resolved.errorMessage });
    }
    const trends = await getPatientLabTrends(resolved.patient._id);
    return res.json({ patientId: resolved.patient._id, trends });
  } catch (error) {
    logger.error('Vault getVaultLabTrends failed', { error });
    return res.status(500).json({ message: 'Unable to load lab trends.' });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// Vault Overview, Consents, Family Plans, Export & Emergency Card
// ─────────────────────────────────────────────────────────────────────────────
export const getVaultOverview = async (req, res) => {
  try {
    const ownPatient = await Patient.findOne({ user: req.user._id }).populate(
      'user',
      'firstName lastName email'
    );
    if (!ownPatient) {
      return res.status(404).json({ message: 'Patient profile not found.' });
    }

    const authorizedIds = await getAuthorizedPatientIds({
      userId: req.user._id,
      permission: 'canView',
    });

    const accessiblePatients = await Patient.find({ _id: { $in: authorizedIds } })
      .populate('user', 'firstName lastName email')
      .select('_id user abhaAddress abhaNumber abhaVerified bloodGroup')
      .lean();

    const [planStatus, consents, countsAgg] = await Promise.all([
      getPatientVaultPlanStatus(ownPatient._id),
      getVaultConsentsState(req.user._id),
      MedicalRecord.aggregate([
        {
          $match: {
            patient: ownPatient._id,
            fileKey: { $exists: true, $ne: '' },
          },
        },
        {
          $group: {
            _id: { type: '$type', source: '$source' },
            count: { $sum: 1 },
          },
        },
      ]),
    ]);

    const byType = {};
    const bySource = {};
    for (const row of countsAgg) {
      if (row._id.type) byType[row._id.type] = (byType[row._id.type] || 0) + row.count;
      if (row._id.source) bySource[row._id.source] = (bySource[row._id.source] || 0) + row.count;
    }

    return res.json({
      patient: {
        _id: ownPatient._id,
        name: `${ownPatient.user?.firstName || ''} ${ownPatient.user?.lastName || ''}`.trim(),
        abhaNumber: ownPatient.abhaNumber || '',
        abhaAddress: ownPatient.abhaAddress || '',
        abhaVerified: Boolean(ownPatient.abhaVerified),
        abhaVerifiedAt: ownPatient.abhaVerifiedAt || null,
        abhaLinkMode: ownPatient.abhaLinkMode || '',
        abhaAutoShareTypes: ownPatient.abhaAutoShareTypes || ['Report', 'Prescription', 'Lab', 'Discharge'],
      },
      storageBackend: storage.backendName,
      plan: planStatus,
      consents,
      counts: { byType, bySource },
      accessiblePatients: accessiblePatients.map((p) => ({
        _id: p._id,
        isSelf: String(p._id) === String(ownPatient._id),
        name: `${p.user?.firstName || ''} ${p.user?.lastName || ''}`.trim() || 'Family Member',
        email: p.user?.email || '',
        abhaVerified: Boolean(p.abhaVerified),
      })),
    });
  } catch (error) {
    logger.error('Vault getVaultOverview failed', { userId: req.user?._id, error });
    return res.status(500).json({ message: 'Unable to load Vault overview.' });
  }
};

export const getVaultConsents = async (req, res) => {
  try {
    const consents = await getVaultConsentsState(req.user._id);
    return res.json({ consents });
  } catch (error) {
    logger.error('Vault getVaultConsents failed', { error });
    return res.status(500).json({ message: 'Unable to load Vault consents.' });
  }
};

export const updateVaultConsent = async (req, res) => {
  try {
    const { purpose, granted, language = 'en', reason = '' } = req.body;
    const doc = await setVaultConsent({
      userId: req.user._id,
      purpose,
      granted: Boolean(granted),
      language,
      reason,
      req,
    });
    const consents = await getVaultConsentsState(req.user._id);
    return res.json({
      message: `Consent ${purpose} ${granted ? 'granted' : 'withdrawn'} successfully.`,
      consent: doc,
      consents,
    });
  } catch (error) {
    logger.error('Vault updateVaultConsent failed', { error });
    return res.status(error.status || 500).json({
      message: error.message || 'Unable to update consent.',
    });
  }
};

export const getVaultPlans = async (req, res) => {
  try {
    const patient = await Patient.findOne({ user: req.user._id }).select('_id');
    if (!patient) return res.status(404).json({ message: 'Patient profile not found.' });
    const status = await getPatientVaultPlanStatus(patient._id);
    return res.json({
      ...status,
      plans: Object.values(VAULT_FAMILY_PLANS),
    });
  } catch (error) {
    logger.error('Vault getVaultPlans failed', { error });
    return res.status(500).json({ message: 'Unable to load Vault family plans.' });
  }
};

export const createVaultPlanCheckoutOrder = async (req, res) => {
  try {
    const patient = await Patient.findOne({ user: req.user._id }).select('_id');
    if (!patient) return res.status(404).json({ message: 'Patient profile not found.' });
    const order = await createFamilyPlanOrder({
      userId: req.user._id,
      patientId: patient._id,
      planCode: req.body.planCode,
    });
    return res.status(201).json(order);
  } catch (error) {
    logger.error('Vault createVaultPlanCheckoutOrder failed', { error });
    return res.status(error.status || 500).json({
      message: error.message || 'Unable to create family plan order.',
    });
  }
};

export const activateVaultPlan = async (req, res) => {
  try {
    const patient = await Patient.findOne({ user: req.user._id }).select('_id');
    if (!patient) return res.status(404).json({ message: 'Patient profile not found.' });

    const subscription = await verifyAndActivateFamilyPlan({
      userId: req.user._id,
      patientId: patient._id,
      planCode: req.body.planCode,
      razorpayOrderId: req.body.razorpayOrderId,
      razorpayPaymentId: req.body.razorpayPaymentId,
      razorpaySignature: req.body.razorpaySignature,
      req,
    });

    const status = await getPatientVaultPlanStatus(patient._id);
    return res.status(200).json({
      message: 'Family Vault plan activated successfully.',
      subscription,
      planStatus: status,
    });
  } catch (error) {
    logger.error('Vault activateVaultPlan failed', { error });
    return res.status(error.status || 500).json({
      message: error.message || 'Unable to activate family plan.',
    });
  }
};

export const simulateGracePeriodForLocalTesting = async (req, res) => {
  if (process.env.NODE_ENV === 'production') {
    return res.status(403).json({ message: 'Not available in production.' });
  }
  try {
    const patient = await Patient.findOne({ user: req.user._id }).select('_id');
    if (!patient) return res.status(404).json({ message: 'Patient profile not found.' });

    const sub = await FamilySubscription.findOne({ ownerPatient: patient._id }).sort({
      createdAt: -1,
    });
    if (!sub) {
      return res.status(404).json({ message: 'Activate a plan first before simulating grace mode.' });
    }

    const now = Date.now();
    const daysRemaining = Math.max(1, Math.min(60, Number(req.body.graceDaysRemaining) || 45));
    const daysElapsed = 60 - daysRemaining;
    sub.status = 'grace';
    sub.currentPeriodEnd = new Date(now - daysElapsed * 24 * 60 * 60 * 1000);
    sub.graceEndsAt = new Date(now + daysRemaining * 24 * 60 * 60 * 1000);
    await sub.save();

    const status = await getPatientVaultPlanStatus(patient._id);
    return res.json({
      message: `Simulated 60-day grace period (${daysRemaining} days remaining).`,
      planStatus: status,
    });
  } catch (error) {
    logger.error('Vault simulateGracePeriod failed', { error });
    return res.status(500).json({ message: 'Unable to simulate grace period.' });
  }
};

export const exportVaultZip = async (req, res) => {
  try {
    const resolved = await resolveReadablePatient(req);
    if (resolved.errorStatus) {
      return res.status(resolved.errorStatus).json({ message: resolved.errorMessage });
    }
    const { patient } = resolved;

    const records = await MedicalRecord.find({
      patient: patient._id,
      fileKey: { $exists: true, $ne: '' },
    })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    const zip = new AdmZip();
    const manifest = [];

    for (const rec of records) {
      try {
        const { buffer } = await storage.getObjectBuffer(rec.fileKey);
        const ext = (rec.fileKey.split('.').pop() || 'bin').slice(0, 6);
        const safeTitle = String(rec.title || rec.type)
          .replace(/[^a-zA-Z0-9._-]/g, '_')
          .slice(0, 60);
        const zipEntryName = `${rec.type}/${safeTitle}_${String(rec._id).slice(-6)}.${ext}`;
        zip.addFile(zipEntryName, buffer);
        manifest.push({
          id: rec._id,
          file: zipEntryName,
          title: rec.title,
          type: rec.type,
          source: rec.source,
          createdAt: rec.createdAt,
          extractedValues: rec.extractedValues || {},
        });
      } catch (err) {
        logger.warn('Skipped missing object during Vault ZIP export', {
          recordId: rec._id,
          error: err.message,
        });
      }
    }

    zip.addFile(
      'vault-manifest.json',
      Buffer.from(
        JSON.stringify(
          {
            exportedAt: new Date().toISOString(),
            patientId: patient._id,
            recordCount: manifest.length,
            records: manifest,
          },
          null,
          2
        ),
        'utf8'
      )
    );

    const zipBuffer = zip.toBuffer();

    await recordVaultAudit({
      req,
      action: 'VAULT_ZIP_EXPORTED',
      targetPatient: patient._id,
      details: `Exported ${manifest.length} Vault record(s) as ZIP archive.`,
      metadata: { recordCount: manifest.length, bytes: zipBuffer.length },
    });

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="OejaVault-Export-${new Date().toISOString().slice(0, 10)}.zip"`
    );
    return res.status(200).send(zipBuffer);
  } catch (error) {
    logger.error('Vault exportVaultZip failed', { userId: req.user?._id, error });
    return res.status(500).json({ message: 'Unable to export Vault archive.' });
  }
};

export const getEmergencySummaryCard = async (req, res) => {
  try {
    const resolved = await resolveReadablePatient(req);
    if (resolved.errorStatus) {
      return res.status(resolved.errorStatus).json({ message: resolved.errorMessage });
    }
    const { patient } = resolved;

    const [recentPrescriptions, latestLabs] = await Promise.all([
      Prescription.find({ patient: { $in: [patient._id, patient.user?._id || patient.user] } })
        .sort({ createdAt: -1 })
        .limit(3)
        .lean(),
      MedicalRecord.find({
        patient: patient._id,
        type: 'Lab',
        ocrStatus: 'completed',
      })
        .select('title createdAt extractedValues.abnormalCount extractedValues.values')
        .sort({ createdAt: -1 })
        .limit(2)
        .lean(),
    ]);

    const activeMedications = [];
    for (const rx of recentPrescriptions) {
      for (const med of rx.medicines || []) {
        activeMedications.push({
          name: med.name,
          dosage: med.dosage,
          frequency: med.frequency,
          prescribedAt: rx.createdAt,
        });
      }
    }

    return res.json({
      card: {
        patientName: `${patient.user?.firstName || ''} ${patient.user?.lastName || ''}`.trim(),
        bloodGroup: patient.bloodGroup || 'Not recorded',
        allergies: patient.allergies || [],
        medicalHistory: patient.medicalHistory || '',
        emergencyContact: patient.emergencyContact || null,
        abhaNumber: patient.abhaNumber || '',
        abhaAddress: patient.abhaAddress || '',
        abhaVerified: Boolean(patient.abhaVerified),
        activeMedications: activeMedications.slice(0, 10),
        flaggedLabValues: latestLabs
          .flatMap((lab) => lab.extractedValues?.values || [])
          .filter((v) => v.flag === 'high' || v.flag === 'low')
          .slice(0, 6),
        generatedAt: new Date().toISOString(),
      },
    });
  } catch (error) {
    logger.error('Vault getEmergencySummaryCard failed', { error });
    return res.status(500).json({ message: 'Unable to build emergency summary card.' });
  }
};
