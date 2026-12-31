import mongoose from 'mongoose';
import LabReport from '../models/LabReport.js';
import Patient from '../models/Patient.js';
import Doctor from '../models/Doctor.js';
import Appointment from '../models/Appointment.js';
import AccessGrant from '../models/AccessGrant.js';
import { activeGrantFilter } from '../utils/vaultAccessScope.js';
import logger from '../utils/logger.js';
import { ingestBufferToVault } from '../services/vaultIngest.service.js';

const clientMessage = (err) =>
  process.env.NODE_ENV === 'production' ? 'Internal Server Error' : err.message;

// A doctor may write lab data only for a patient they are assigned to through a visit that has started.
const NON_WRITABLE_VISIT_STATUSES = ['Pending', 'Scheduled', 'Cancelled', 'Rejected'];

const denied = (res, status, message) => res.status(status).json({ message });

/**
 * Resolves the patient a provider may write lab data for. The patient comes from the caller's own
 * assigned appointment, never from a bare patient reference in the request.
 * Returns { patient, doctor, appointment } or sends the denial itself and returns null.
 */
async function resolveWritableVisit(req, res) {
  if (req.user.role !== 'Doctor') {
    // Lab partners have no patient-linked order to authorize against, so they cannot write patient records.
    denied(res, 403, 'Only the assigned doctor can add lab reports to a patient record.');
    return null;
  }
  const { appointmentId } = req.body ?? {};
  if (!mongoose.isValidObjectId(appointmentId)) {
    denied(res, 400, 'A valid appointmentId is required.');
    return null;
  }
  const doctor = await Doctor.findOne({ user: req.user._id }).select('_id');
  const appointment = doctor && await Appointment.findOne({
    _id: appointmentId,
    doctor: doctor._id,
    patient: { $ne: null },
    status: { $nin: NON_WRITABLE_VISIT_STATUSES },
  }).select('_id patient');
  if (!appointment) {
    denied(res, 403, 'You are not the assigned doctor for this visit.');
    return null;
  }
  const { patientId } = req.body;
  if (patientId && String(patientId) !== String(appointment.patient)) {
    denied(res, 403, 'The patient does not match this visit.');
    return null;
  }
  return { patient: appointment.patient, doctor, appointment };
}

// @desc    Create a lab report entry
// @route   POST /api/lab-reports
// @access  Private (Doctor/Partner)
export const createLabReport = async (req, res) => {
  try {
    const { testName, resultSummary } = req.body;
    const visit = await resolveWritableVisit(req, res);
    if (!visit) return;

    const report = await LabReport.create({
      patient: visit.patient,
      doctor: visit.doctor._id,
      appointment: visit.appointment._id,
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
    const { testName = 'Partner Lab Report', notes = '' } = req.body;
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ message: 'Lab report file (PDF, JPEG, or PNG) is required.' });
    }
    const visit = await resolveWritableVisit(req, res);
    if (!visit) return;
    const patient = await Patient.findById(visit.patient);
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
      doctor: visit.doctor._id,
      appointment: visit.appointment._id,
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
    const { patientId } = req.params;
    if (!mongoose.isValidObjectId(patientId)) {
      return res.status(400).json({ message: 'Invalid patient ID.' });
    }

    const filter = { patient: patientId };
    const forbidden = { message: 'Forbidden: You need permission to view the selected patient reports.' };
    if (req.user.role === 'Patient') {
      const own = await Patient.findOne({ user: req.user._id }).select('_id');
      if (!own || String(own._id) !== String(patientId)) return res.status(403).json(forbidden);
    } else if (req.user.role === 'Doctor') {
      const doctor = await Doctor.findOne({ user: req.user._id }).select('_id');
      if (!doctor) return res.status(403).json(forbidden);
      const grant = await AccessGrant.findOne({
        ...activeGrantFilter(doctor._id, patientId), scope: 'Lab',
      }).select('_id');
      if (!grant) {
        // Without a Lab grant a doctor sees only the reports they wrote themselves.
        filter.doctor = { $in: [doctor._id, req.user._id] };
        if (!(await LabReport.exists(filter))) return res.status(403).json(forbidden);
      }
    } else if (req.user.role !== 'Admin') {
      return res.status(403).json(forbidden);
    }

    const reports = await LabReport.find(filter)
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
