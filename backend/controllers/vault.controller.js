
import { randomUUID } from 'crypto';
import Patient from '../models/Patient.js';
import storage from '../adapters/storage/index.js';
import logger from '../utils/logger.js';
import { consent, ConsentRequiredError } from '../services/consent.service.js';
import UploadIntent from '../models/UploadIntent.js';
import MedicalRecord from '../models/MedicalRecord.js';
import AuditLog from '../models/AuditLog.js';
import mongoose from 'mongoose';


// Allowed file types for the initial Vault upload flow
const ALLOWED_FILE_TYPES = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
};


export const createUploadUrl = async (req, res) => {
  let uploadIntent;

  try {
    if (req.user?.role !== 'Patient') {
      return res.status(403).json({
        message: 'Only patients can upload Vault records.',
      });
    }

    const { contentType } = req.body;

    if (!ALLOWED_FILE_TYPES[contentType]) {
      return res.status(400).json({
        message: 'Only PDF, JPEG and PNG files are allowed.',
      });
    }

    // Find the logged-in patient's profile
    const patient = await Patient.findOne({
      user: req.user._id,
    }));

    if (!patient) {
      return res.status(404).json({
        message: 'Patient profile not found.',
      });
    }

    // 4. Enforce active versioned vault_keep consent before issuing upload URL
    await consent.require(patient._id, 'vault_keep');

    // 4. Generate a unique storage key on the server
    const fileKey =
      `patients/${patient._id}/${randomUUID()}.${ALLOWED_FILE_TYPES[contentType]}`;

    // Upload URL expires in 5 minutes
    const uploadUrlExpiresIn = 300;

    // UploadIntent remains valid for 30 minutes
    const intentExpiresAt = new Date(
      Date.now() + 30 * 60 * 1000
    );

    // First, register the upload request in MongoDB
    uploadIntent = await UploadIntent.create({
      patient: patient._id,
      createdBy: req.user._id,
      fileKey,
      contentType,
      status: 'pending',
      expiresAt: intentExpiresAt,
    });

    // Generate the signed MinIO upload URL
    const uploadUrl = await storage.putUrl(
      fileKey,
      contentType,
      uploadUrlExpiresIn
    );

    return res.status(200).json({
      message: 'Upload URL generated successfully.',
      uploadUrl,
      fileKey,
      expiresIn: uploadUrlExpiresIn,
      intentId: uploadIntent._id,
      requiredHeaders: {
        'Content-Type': contentType,
      },
    });

  } catch (error) {
    // Remove the intent if URL generation failed
    if (uploadIntent) {
      await UploadIntent.deleteOne({
        _id: uploadIntent._id,
      }).catch(() => {});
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


const ALLOWED_RECORD_TYPES = [
  'Report',
  'Prescription',
  'Lab',
  'Discharge',
  'Bill',
  'Photo',
];

export const createRecord = async (req, res) => {
  let createdRecord;

  try {
    // Only authenticated patients can create Vault records
    if (req.user?.role !== 'Patient') {
      return res.status(403).json({
        message: 'Only patients can create Vault records.',
      });
    }

    const { intentId, type } = req.body;

    // Validate request
    if (!intentId || !type) {
      return res.status(400).json({
        message: 'intentId and type are required.',
      });
    }

    if (!ALLOWED_RECORD_TYPES.includes(type)) {
      return res.status(400).json({
        message: 'Invalid record type.',
      });
    }

    // Find the logged-in patient's profile
    const patient = await Patient.findOne({
      user: req.user._id,
    });

    if (!patient) {
      return res.status(404).json({
        message: 'Patient profile not found.',
      });
    }

    // Find an upload intent belonging to this patient and user
    const intent = await UploadIntent.findOne({
      _id: intentId,
      patient: patient._id,
      createdBy: req.user._id,
    });

    if (!intent) {
      return res.status(404).json({
        message: 'Upload intent not found.',
      });
    }

    // Check intent status
    if (intent.status !== 'pending') {
      return res.status(409).json({
        message: 'This upload has already been used.',
      });
    }

    // Check expiration
    if (intent.expiresAt <= new Date()) {
      return res.status(410).json({
        message: 'Upload intent has expired.',
      });
    }

    // Extra ownership check on the MinIO key
    if (!intent.fileKey.startsWith(`patients/${patient._id}/`)) {
      return res.status(403).json({
        message: 'Invalid file ownership.',
      });
    }

    // Verify the actual object exists in MinIO
    const file = await storage.headObject(intent.fileKey);

    if (!file) {
      return res.status(400).json({
        message: 'File has not been uploaded to storage.',
      });
    }

    // Verify actual content type
    if (file.contentType !== intent.contentType) {
      return res.status(400).json({
        message: 'Uploaded file type does not match the requested type.',
      });
    }

    // Create the MedicalRecord using trusted database values
    createdRecord = await MedicalRecord.create({
      patient: patient._id,
      type,
      source: 'upload',
      fileKey: intent.fileKey,
      extractedValues: {},
    });

    // Mark the intent as attached only if it is still pending
    const updatedIntent = await UploadIntent.updateOne(
      {
        _id: intent._id,
        status: 'pending',
        expiresAt: { $gt: new Date() },
      },
      {
        $set: { status: 'attached' },
      }
    );

    // Handle duplicate or concurrent requests
    if (updatedIntent.modifiedCount !== 1) {
      await MedicalRecord.deleteOne({
        _id: createdRecord._id,
      });

      createdRecord = null;

      return res.status(409).json({
        message: 'Upload intent is no longer available.',
      });
    }

    return res.status(201).json({
      message: 'Vault record saved successfully.',
      record: {
        _id: createdRecord._id,
        type: createdRecord.type,
        source: createdRecord.source,
        createdAt: createdRecord.createdAt,
      },
    });

  } catch (error) {
    // Avoid leaving a record behind if saving fails
    if (createdRecord) {
      await MedicalRecord.deleteOne({
        _id: createdRecord._id,
      }).catch(() => {});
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
    // Only patients can access their Vault records
    if (req.user?.role !== 'Patient') {
      return res.status(403).json({
        message: 'Only patients can access Vault records.',
      });
    }

    // Find the logged-in patient's profile
    const patient = await Patient.findOne({
      user: req.user._id,
    });

    if (!patient) {
      return res.status(404).json({
        message: 'Patient profile not found.',
      });
    }

    // Fetch only Vault records belonging to this patient
    const records = await MedicalRecord.find({
      patient: patient._id,
      fileKey: { $exists: true, $ne: '' },
    })
      .select('_id type source createdAt updatedAt')
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json({
      message: 'Vault records fetched successfully.',
      count: records.length,
      records,
    });

  } catch (error) {
    logger.error('Vault getPatientRecords failed', {
      userId: req.user?._id,
      error,
    });

    return res.status(500).json({
      message: 'Unable to fetch Vault records.',
    });
  }
};


export const downloadRecord = async (req, res) => {
  try {
    if (req.user?.role !== 'Patient') {
      return res.status(403).json({
        message: 'Only patients can download Vault records.',
      });
    }

    const { id } = req.params;

    // Validate MongoDB record ID
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        message: 'Invalid record ID.',
      });
    }

    // Identify the logged-in patient
    const patient = await Patient.findOne({
      user: req.user._id,
    });

    if (!patient) {
      return res.status(404).json({
        message: 'Patient profile not found.',
      });
    }

    // Find a record belonging to this patient
    const record = await MedicalRecord.findOne({
      _id: id,
      patient: patient._id,
      fileKey: { $exists: true, $ne: '' },
    });

    if (!record) {
      return res.status(404).json({
        message: 'Vault record not found.',
      });
    }

    // Generate a temporary download URL (5 minutes)
    const expiresIn = 300;

    const downloadUrl = await storage.getUrl(
      record.fileKey,
      expiresIn
    );

    // Record the download in the audit log
    await AuditLog.create({
      action: 'VAULT_RECORD_DOWNLOADED',
      performedBy: req.user._id,
      targetPatient: patient._id,
      recordId: record._id,
      details: 'Patient downloaded a Vault record.',
    });

    return res.status(200).json({
      message: 'Download URL generated successfully.',
      downloadUrl,
      expiresIn,
    });

  } catch (error) {
    logger.error('Vault downloadRecord failed', {
      userId: req.user?._id,
      recordId: req.params.id,
      error,
    });

    return res.status(500).json({
      message: 'Unable to generate download URL.',
    });
  }
};


export const deleteRecord = async (req, res) => {
  try {
    if (req.user?.role !== 'Patient') {
      return res.status(403).json({
        message: 'Only patients can delete Vault records.',
      });
    }

    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        message: 'Invalid record ID.',
      });
    }

    const patient = await Patient.findOne({
      user: req.user._id,
    });

    if (!patient) {
      return res.status(404).json({
        message: 'Patient profile not found.',
      });
    }

    // Find only a record owned by this patient
    const record = await MedicalRecord.findOne({
      _id: id,
      patient: patient._id,
      fileKey: { $exists: true, $ne: '' },
    });

    if (!record) {
      return res.status(404).json({
        message: 'Vault record not found.',
      });
    }

    // Record the deletion attempt before deleting the file
    await AuditLog.create({
      action: 'VAULT_RECORD_DELETED',
      performedBy: req.user._id,
      targetPatient: patient._id,
      recordId: record._id,
      details: 'Patient requested deletion of a Vault record.',
    });

    // Delete actual file from MinIO
    await storage.deleteObject(record.fileKey);

    // Delete metadata from MongoDB
    await MedicalRecord.deleteOne({
      _id: record._id,
      patient: patient._id,
    });

    return res.status(200).json({
      message: 'Vault record deleted successfully.',
    });

  } catch (error) {
    logger.error('Vault deleteRecord failed', {
      userId: req.user?._id,
      recordId: req.params.id,
      error,
    });

    return res.status(500).json({
      message: 'Unable to delete Vault record.',
    });
  }
};
