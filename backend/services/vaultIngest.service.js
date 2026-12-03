import { randomUUID } from 'node:crypto';
import MedicalRecord from '../models/MedicalRecord.js';
import Patient from '../models/Patient.js';
import storage from '../adapters/storage/index.js';
import logger from '../utils/logger.js';
import {
  ABDM_FHIR_MAP,
  VAULT_ALLOWED_MIME_TYPES,
  VAULT_MAX_FILE_SIZE_BYTES,
  VAULT_RECORD_SOURCES,
  VAULT_RECORD_TYPES,
} from '../constants/vault.js';
import {
  computeFileSha256,
  recordVaultAudit,
  verifyMagicBytes,
} from '../utils/vaultFileSecurity.js';
import { enqueueLabOcr, runLocalLabOcrForRecord } from './vaultOcr.service.js';
import { hasActiveVaultConsent } from './vaultConsent.service.js';

let abdmM2Registrar = null;

/**
 * Allows the ABDM service to register its M2 auto-registration hook without circular imports.
 */
export const registerAbdmM2Hook = (fn) => {
  abdmM2Registrar = typeof fn === 'function' ? fn : null;
};

const resolveAbhaConfig = (source, abhaOverride = null) => {
  if (abhaOverride) return abhaOverride;
  const mapping = ABDM_FHIR_MAP[source];
  if (!mapping || !mapping.shareable) {
    return {
      status: source === 'abdm' ? 'fetched' : 'not_applicable',
      hiType: '',
      fhirResourceType: '',
    };
  }
  return {
    status: 'private',
    hiType: mapping.hiType,
    fhirResourceType: mapping.fhirResourceType,
  };
};

/**
 * Unified internal ingest pipeline for all Oeja Vault records:
 * Scan, Care, Rekha, Partner Lab, Patient Upload, and ABDM M3 Fetch.
 */
export const ingestBufferToVault = async ({
  patientId,
  buffer,
  mimeType,
  type,
  source,
  title = '',
  notes = '',
  diagnosis = '',
  doctor = null,
  appointment = null,
  tags = [],
  uploadedBy = null,
  metadata = {},
  extractedValues = null,
  abhaOverride = null,
  hiTypeOverride = '',
  runOcrSync = false,
  skipMagicCheck = false,
  req = null,
}) => {
  if (!VAULT_RECORD_TYPES.includes(type)) {
    const err = new Error(`Invalid Vault record type: ${type}`);
    err.status = 400;
    throw err;
  }
  if (!VAULT_RECORD_SOURCES.includes(source)) {
    const err = new Error(`Invalid Vault record source: ${source}`);
    err.status = 400;
    throw err;
  }

  const ext = VAULT_ALLOWED_MIME_TYPES[mimeType];
  if (!ext) {
    const err = new Error('Only PDF, JPEG, and PNG files are allowed in Oeja Vault.');
    err.status = 400;
    throw err;
  }

  const fileBuffer = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  if (fileBuffer.length === 0 || fileBuffer.length > VAULT_MAX_FILE_SIZE_BYTES) {
    const err = new Error(
      `File size must be between 1 byte and ${Math.round(VAULT_MAX_FILE_SIZE_BYTES / (1024 * 1024))} MB.`
    );
    err.status = 400;
    throw err;
  }

  if (!skipMagicCheck) {
    const magic = verifyMagicBytes(fileBuffer, mimeType);
    if (!magic.valid) {
      const err = new Error(magic.reason);
      err.status = 400;
      throw err;
    }
  }

  const patient = await Patient.findById(patientId);
  if (!patient) {
    const err = new Error('Patient profile not found.');
    err.status = 404;
    throw err;
  }

  const fileHash = computeFileSha256(fileBuffer);
  const existingDuplicate = await MedicalRecord.findOne({
    patient: patient._id,
    fileHash,
    fileKey: { $exists: true, $ne: '' },
  })
    .select('_id title createdAt')
    .lean();

  const fileKey = `patients/${patient._id}/${source}/${randomUUID()}.${ext}`;
  await storage.putObject(fileKey, fileBuffer, mimeType);

  const abhaSync = resolveAbhaConfig(source, abhaOverride);
  if (hiTypeOverride) {
    abhaSync.hiType = hiTypeOverride;
    abhaSync.fhirResourceType = hiTypeOverride;
  }

  const isLab = type === 'Lab';
  const record = await MedicalRecord.create({
    patient: patient._id,
    ...(doctor ? { doctor } : {}),
    ...(appointment ? { appointment } : {}),
    type,
    source,
    recordType:
      type === 'Prescription'
        ? 'Prescription'
        : type === 'Lab'
          ? 'Lab Result'
          : 'Uploaded Document',
    title: String(title || `${type} (${source})`).slice(0, 200),
    diagnosis: String(diagnosis || ''),
    notes: String(notes || ''),
    fileKey,
    mimeType,
    fileSize: fileBuffer.length,
    fileHash,
    storageBackend: storage.backendName,
    tags: Array.isArray(tags) ? tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 10) : [],
    uploadedBy: uploadedBy || req?.user?._id || patient.user,
    ocrStatus: isLab ? 'pending' : 'none',
    extractedValues: extractedValues || {},
    abhaSync,
    metadata,
  });

  await recordVaultAudit({
    req,
    action: 'VAULT_RECORD_INGESTED',
    performedBy: uploadedBy || req?.user?._id || patient.user,
    targetPatient: patient._id,
    recordId: record._id,
    details: `Saved ${type} record from ${source} into private Vault.`,
    metadata: {
      source,
      type,
      fileSize: fileBuffer.length,
      storageBackend: storage.backendName,
      duplicateOf: existingDuplicate?._id || null,
    },
  });

  // Trigger automatic local OCR for Lab reports
  if (isLab) {
    if (runOcrSync) {
      await runLocalLabOcrForRecord(record._id);
    } else {
      enqueueLabOcr(record._id);
    }
  }

  // Trigger ABHA M2 CareContext auto-registration if eligible & patient consented (abha_share)
  if (
    abdmM2Registrar &&
    abhaSync.status === 'private' &&
    source !== 'rekha' &&
    source !== 'abdm' &&
    patient.abhaVerified
  ) {
    const allowedTypes = patient.abhaAutoShareTypes || ['Report', 'Prescription', 'Lab', 'Discharge'];
    if (allowedTypes.includes(type)) {
      const canShare = await hasActiveVaultConsent(patient.user, 'abha_share').catch(() => false);
      if (canShare) {
        abdmM2Registrar({ patient, record }).catch((err) => {
          logger.warn('ABDM M2 auto-registration skipped/failed', {
            recordId: record._id,
            error: err.message,
          });
        });
      }
    }
  }

  return {
    record,
    duplicateWarning: existingDuplicate
      ? {
          existingRecordId: existingDuplicate._id,
          existingTitle: existingDuplicate.title,
          uploadedAt: existingDuplicate.createdAt,
        }
      : null,
  };
};
