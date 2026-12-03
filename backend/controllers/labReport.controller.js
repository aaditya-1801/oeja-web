import mongoose from 'mongoose';
import LabReport from '../models/LabReport.js';
import Patient from '../models/Patient.js';
import logger from '../utils/logger.js';
import { ingestBufferToVault } from '../services/vaultIngest.service.js';

const clientMessage = (err) =>
  process.env.NODE_ENV === 'production' ? 'Internal Server Error' : err.message;

// @desc    Create a lab report entry
// @route   POST /api/lab-reports
// @access  Private (Doctor/Partner)
export const createLabReport = async (req, res) => {
  try {
    const { patientId, testName, resultSummary, appointmentId } = req.body;

    const report = await LabReport.create({
      patient: patientId,
      doctor: req.user._id,
      appointment: appointmentId,
      testName,
      resultSummary,
    });

    res.status(201).json(report);
  } catch (error) {
    logger.error('createLabReport failed', { userId: req.user?._id, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};

// @desc    Partner Lab or Doctor uploads a lab report file directly into a patient's Oeja Vault (source: partner)
// @route   POST /api/lab-reports/vault-upload
// @access  Private (Partner/Doctor)
export const uploadPartnerLabToVault = async (req, res) => {
  try {
    const { patientId, testName = 'Partner Lab Report', notes = '' } = req.body;
    if (!mongoose.isValidObjectId(patientId)) {
      return res.status(400).json({ message: 'Valid patientId is required.' });
    }
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ message: 'Lab report file (PDF, JPEG, or PNG) is required.' });
    }

    const patient =
      (await Patient.findById(patientId)) || (await Patient.findOne({ user: patientId }));
    if (!patient) {
      return res.status(404).json({ message: 'Patient profile not found.' });
    }

    const { record, duplicateWarning } = await ingestBufferToVault({
      patientId: patient._id,
      buffer: req.file.buffer,
      mimeType: req.file.mimetype,
      type: 'Lab',
      source: 'partner',
      title: String(testName || req.file.originalname || 'Partner Lab Report').slice(0, 200),
      notes: String(notes || '').slice(0, 1000),
      uploadedBy: req.user._id,
      hiTypeOverride: 'HealthDocumentRecord',
      metadata: {
        partnerUserId: req.user._id,
        originalName: req.file.originalname,
      },
      req,
    });

    const labReport = await LabReport.create({
      patient: patient._id,
      doctor: req.user._id,
      testName: record.title,
      resultSummary: notes || 'Uploaded directly to Oeja Vault (OCR processing queued).',
    }).catch(() => null);

    return res.status(201).json({
      message: 'Partner lab report saved into patient Oeja Vault and queued for OCR.',
      vaultRecord: record,
      labReport,
      duplicateWarning,
    });
  } catch (error) {
    logger.error('uploadPartnerLabToVault failed', { userId: req.user?._id, error });
    return res.status(error.status || 500).json({ message: clientMessage(error) });
  }
};

// @desc    Get all reports for a patient
// @route   GET /api/lab-reports/patient/:patientId
// @access  Private
export const getPatientReports = async (req, res) => {
  try {
    const reports = await LabReport.find({ patient: req.params.patientId })
      .populate('doctor', 'specialization')
      .populate({ path: 'doctor', populate: { path: 'user', select: 'firstName lastName' } })
      .sort({ createdAt: -1 });

    res.json(reports);
  } catch (error) {
    logger.error('getPatientReports failed', {
      patientId: req.params.patientId,
      userId: req.user?._id,
      error,
    });
    res.status(500).json({ message: clientMessage(error) });
  }
};
