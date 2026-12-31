import MedicalRecord from "../models/MedicalRecord.js";
import Doctor from "../models/Doctor.js";
import Patient from "../models/Patient.js";
import MedicalRecordAccess from "../models/MedicalRecordAccess.js";
import AccessGrant from "../models/AccessGrant.js";
import { activeGrantFilter, scopedMedicalRecords } from "../utils/vaultAccessScope.js";
import AuditLog from "../models/AuditLog.js";
import Notification from "../models/Notification.js";
import Appointment from "../models/Appointment.js";
import logger from "../utils/logger.js";
import mongoose from "mongoose";
import { sendStoredMedicalDocument } from "../utils/recordDocument.js";

/** A doctor may ask for record access only with a live or past (not rejected/cancelled) appointment. */
export const ACCESS_ELIGIBLE_APPOINTMENT_STATUSES = ["Scheduled", "Accepted", "Completed"];

/** Same rule as the prescription flow: no prescriptions for visits that were never accepted or were closed without a visit. */
const NON_PRESCRIBABLE_STATUSES = ["Pending", "Scheduled", "Cancelled", "Rejected"];

const clientMessage = (err) =>
  process.env.NODE_ENV === "production" ? "Internal Server Error" : err.message;

// @desc    Create a new Medical Record / Prescription
// @route   POST /api/medical-records
// @access  Private (Doctor only)
export const createMedicalRecord = async (req, res) => {
  try {
    const { appointmentId, patientId, diagnosis, medications, doctorNotes } = req.body;

    const doctor = await Doctor.findOne({ user: req.user._id });
    if (!doctor) {
      return res
        .status(404)
        .json({ message: "Doctor profile not found. Cannot create record." });
    }

    // A read grant is not write authority. The patient comes from the doctor's own assigned visit,
    // never from a bare patient reference in the request.
    if (!mongoose.isValidObjectId(appointmentId)) {
      return res.status(400).json({ message: "A valid appointmentId is required to save a prescription." });
    }
    const visit = await Appointment.findOne({
      _id: appointmentId,
      doctor: doctor._id,
      patient: { $ne: null },
      status: { $nin: NON_PRESCRIBABLE_STATUSES },
    }).select("_id patient");
    if (!visit) {
      return res.status(403).json({ message: "You are not the assigned doctor for this visit." });
    }
    if (patientId && String(patientId) !== String(visit.patient)) {
      return res.status(403).json({ message: "The patient does not match this visit." });
    }

    const record = await MedicalRecord.create({
      patient: visit.patient,
      doctor: doctor._id,
      condition: diagnosis,
      diagnosis: diagnosis,
      medications: medications,
      notes: doctorNotes,
      doctorNotes: doctorNotes,
      recordType: "Prescription",
    });

    res
      .status(201)
      .json({ message: "Prescription saved successfully!", record });
  } catch (error) {
    logger.error("createMedicalRecord failed", {
      userId: req.user?._id,
      error,
    });
    res.status(500).json({ message: clientMessage(error) });
  }
};

// @desc    Get all medical records for a specific patient
// @route   GET /api/medical-records/patient/:patientId
// @access  Private (Doctor, Patient, Admin)
export const getPatientRecords = async (req, res) => {
  try {
    const { patientId } = req.params;

    if (req.user.role === "Patient") {
      if (!mongoose.isValidObjectId(patientId)) return res.status(400).json({ message: "Invalid patient ID." });
      const own = await Patient.findOne({ user: req.user._id });
      const allowed = own && String(own._id) === patientId;
      if (!allowed) {
        return res
          .status(403)
          .json({
            message: "Forbidden: You need permission to view the selected patient records.",
          });
      }
    } else if (req.user.role === "Doctor") {
      const doctor = await Doctor.findOne({ user: req.user._id });
      if (!doctor) {
        return res
          .status(403)
          .json({ message: "Forbidden: Doctor profile not found." });
      }
      const accessGrant = await AccessGrant.findOne(activeGrantFilter(doctor._id, patientId));
      if (!accessGrant) {
        return res
          .status(403)
          .json({
            message: "Forbidden: No active, unexpired Vault access grant.",
          });
      }
      const scopedRecords = await MedicalRecord.find({
        ...scopedMedicalRecords(patientId, accessGrant.scope, accessGrant.recordIds),
        fileKey: { $exists: true, $ne: "" },
      }).sort({ createdAt: -1 });
      for (const record of scopedRecords) {
        await AuditLog.create({
          action: "RECORD_READ",
          performedBy: req.user._id,
          targetPatient: patientId,
          recordId: record._id,
          details: `Doctor read Vault record via legacy-compatible endpoint. IP=${req.ip || "unknown"}`,
        });
      }
      return res.json(scopedRecords);
    }

    const records = await MedicalRecord.find({ patient: patientId })
      .populate({
        path: "doctor",
        populate: { path: "user", select: "firstName lastName specialization" },
      })
      .sort({ createdAt: -1 });

    res.json(records);
  } catch (error) {
    logger.error("getPatientRecords failed", {
      patientId: req.params.patientId,
      userId: req.user?._id,
      error,
    });
    res.status(500).json({ message: clientMessage(error) });
  }
};

// Authenticated preview for legacy Cloudinary uploads owned by the patient.
export const previewMedicalRecord = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid record ID.' });
    }
    const patient = await Patient.findOne({ user: req.user._id }).select('_id');
    if (!patient) return res.status(404).json({ message: 'Patient profile not found.' });
    const patientId = req.query?.patientId || String(patient._id);
    if (!mongoose.isValidObjectId(patientId)) return res.status(400).json({ message: 'Invalid patient ID.' });
    if (String(patientId) !== String(patient._id)) {
      return res.status(403).json({ message: 'You do not have permission to view the selected patient records.' });
    }
    const record = await MedicalRecord.findOne({ _id: req.params.id, patient: patient._id });
    if (!record?.fileUrl || record.fileKey) return res.status(404).json({ message: 'Medical document not found.' });
    return await sendStoredMedicalDocument(res, record);
  } catch (error) {
    logger.error('Medical record preview failed', { errorName: error.name, recordId: req.params.id });
    return res.status(502).json({ message: 'Unable to retrieve the uploaded document.' });
  }
};

// @desc    Doctor requests access to patient records
// @route   POST /api/medical-records/request-access
// @access  Private (Doctor only)
export const requestAccess = async (req, res) => {
  try {
    const { patientId } = req.body;

    const doctor = await Doctor.findOne({ user: req.user._id });
    if (!doctor) {
      return res.status(404).json({ message: "Doctor profile not found" });
    }

    const patient = await Patient.findById(patientId);
    if (!patient) {
      return res.status(404).json({ message: "Patient not found" });
    }

    // Check if doctor has existing or past appointment with patient
    const hasAppointment = await Appointment.findOne({
      doctor: doctor._id,
      patient: patientId,
      status: { $in: ACCESS_ELIGIBLE_APPOINTMENT_STATUSES },
    });

    if (!hasAppointment) {
      return res.status(403).json({
        message:
          "You can only request access for patients with existing or past appointments.",
      });
    }

    const existing = await MedicalRecordAccess.findOne({
      doctor: doctor._id,
      patient: patientId,
      status: "Pending",
    });

    if (existing) {
      return res
        .status(400)
        .json({ message: "Access request already pending" });
    }

    // Create access request
    const accessRequest = await MedicalRecordAccess.create({
      doctor: doctor._id,
      patient: patientId,
      status: "Pending",
    });

    // Notify the patient
    await Notification.create({
      recipient: patient.user,
      message: `Dr. ${req.user.firstName} ${req.user.lastName} has requested access to your medical records.`,
      type: "RecordAccessRequest",
      relatedId: accessRequest._id,
    });

    // Log the action
    await AuditLog.create({
      action: "DOCTOR_REQUESTED_ACCESS",
      performedBy: req.user._id,
      targetPatient: patientId,
      details: `Doctor requested access to patient records`,
    });

    res
      .status(201)
      .json({ message: "Access request sent to patient", accessRequest });
  } catch (error) {
    logger.error("requestAccess failed", { userId: req.user?._id, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};

// @desc    Patient approves or rejects doctor access request
// @route   PUT /api/medical-records/respond-access/:requestId
// @access  Private (Patient only)
export const respondToAccessRequest = async (req, res) => {
  const { status } = req.body;
  if (!['Approved', 'Rejected'].includes(status)) return res.status(400).json({ message: 'Status must be Approved or Rejected' });
  // The old route uses the same patient-owned selection and expiry validation.
  const { respondVaultAccessRequest } = await import('./vaultAccess.controller.js');
  req.params.id = req.params.requestId;
  req.body.decision = status === 'Approved' ? 'approve' : 'deny';
  return respondVaultAccessRequest(req, res);
};

// @desc    Get all pending access requests for a patient
// @route   GET /api/medical-records/access-requests
// @access  Private (Patient only)
export const getAccessRequests = async (req, res) => {
  try {
    const patient = await Patient.findOne({ user: req.user._id });
    if (!patient) {
      return res.status(404).json({ message: "Patient profile not found" });
    }

    const requests = await MedicalRecordAccess.find({ patient: patient._id })
      .populate({
        path: "doctor",
        populate: { path: "user", select: "firstName lastName" },
      })
      .sort({ createdAt: -1 });

    res.json(requests);
  } catch (error) {
    logger.error("getAccessRequests failed", { userId: req.user?._id, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};

// @desc    Doctor views patient records after approval
// @route   GET /api/medical-records/approved/:patientId
// @access  Private (Doctor only)
export const getApprovedPatientRecords = async (req, res) => {
  try {
    const { patientId } = req.params;

    const doctor = await Doctor.findOne({ user: req.user._id });
    if (!doctor) {
      return res.status(404).json({ message: "Doctor profile not found" });
    }

    // Access is governed by the new scoped, expiring AccessGrant model.
    const accessGrant = await AccessGrant.findOne(activeGrantFilter(doctor._id, patientId));
    if (!accessGrant) {
      return res
        .status(403)
        .json({ message: "No active, unexpired Vault access grant." });
    }

    const records = await MedicalRecord.find({
      ...scopedMedicalRecords(patientId, accessGrant.scope, accessGrant.recordIds),
      fileKey: { $exists: true, $ne: "" },
    }).sort({ createdAt: -1 });

    for (const record of records) {
      await AuditLog.create({
        action: "RECORD_READ",
        performedBy: req.user._id,
        targetPatient: patientId,
        recordId: record._id,
        details: `Doctor read Vault record. IP=${req.ip || "unknown"}`,
      });
    }
    res.json(records);
  } catch (error) {
    logger.error("getApprovedPatientRecords failed", {
      userId: req.user?._id,
      patientId: req.params.patientId,
      error,
    });
    res.status(500).json({ message: clientMessage(error) });
  }
};
