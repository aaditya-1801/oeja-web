import MedicalRecord from "../models/MedicalRecord.js";
import Doctor from "../models/Doctor.js";
import Patient from "../models/Patient.js";
import MedicalRecordAccess from "../models/MedicalRecordAccess.js";
import AccessGrant from "../models/AccessGrant.js";
import AuditLog from "../models/AuditLog.js";
import Notification from "../models/Notification.js";
import Appointment from "../models/Appointment.js";
import logger from "../utils/logger.js";
import mongoose from "mongoose";
import { documentFilename, sendStoredMedicalDocument } from "../utils/recordDocument.js";
import { canUserViewPatientVault } from "../services/patientFamilyAccess.service.js";

/** A doctor may ask for record access only with a live or past (not rejected/cancelled) appointment. */
export const ACCESS_ELIGIBLE_APPOINTMENT_STATUSES = ["Scheduled", "Accepted", "Completed"];

const clientMessage = (err) =>
  process.env.NODE_ENV === "production" ? "Internal Server Error" : err.message;

// @desc    Create a new Medical Record / Prescription
// @route   POST /api/medical-records
// @access  Private (Doctor only)
export const createMedicalRecord = async (req, res) => {
  try {
    const { patientId, diagnosis, medications, doctorNotes } = req.body;

    const doctor = await Doctor.findOne({ user: req.user._id });
    if (!doctor) {
      return res
        .status(404)
        .json({ message: "Doctor profile not found. Cannot create record." });
    }

    const record = await MedicalRecord.create({
      patient: patientId,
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
      const allowed = own && (String(own._id) === patientId || await canUserViewPatientVault({ userId: req.user._id, targetPatientId: patientId }));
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
      const accessGrant = await AccessGrant.findOne({
        doctor: doctor._id,
        patient: patientId,
        status: "active",
        expiresAt: { $gt: new Date() },
        revokedAt: null,
      });
      if (!accessGrant) {
        return res
          .status(403)
          .json({
            message: "Forbidden: No active, unexpired Vault access grant.",
          });
      }
      const scopedRecords = await MedicalRecord.find({
        patient: patientId,
        type: { $in: accessGrant.scope },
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

// @desc    Patient uploads a medical record
// @route   POST /api/medical-records/upload
// @access  Private (Patient only)
export const uploadMedicalRecord = async (req, res) => {
  try {
    // Debug-only logs removed from production. Use logger.debug which is
    // a no-op in production to avoid leaking file metadata and config values.
    logger.debug("Medical record upload received", {
      hasFile: !!req.file,
      cloudinaryName: process.env.CLOUDINARY_CLOUD_NAME ? "(set)" : "(missing)",
    });

    if (!req.file) {
      return res.status(400).json({ message: "No file uploaded" });
    }

    const patient = await Patient.findOne({ user: req.user._id });
    if (!patient) {
      return res.status(404).json({ message: "Patient profile not found" });
    }

    const fileUrl = req.file.path.startsWith("http")
      ? req.file.path
      : `${req.protocol}://${req.get("host")}/${req.file.path.replace(/\\/g, "/")}`;

    const newRecord = await MedicalRecord.create({
      patient: patient._id,
      fileUrl,
      originalFilename: documentFilename(req.file.originalname, req.file.mimetype),
      mimeType: req.file.mimetype,
      fileSize: req.file.size,
      recordType: "Uploaded Document",
      diagnosis: "Uploaded Report",
    });

    // Log the upload
    await AuditLog.create({
      action: "PATIENT_UPLOADED_RECORD",
      performedBy: req.user._id,
      targetPatient: patient._id,
      recordId: newRecord._id,
      details: "Patient uploaded a medical record",
    });

    res.status(201).json({
      message: "File uploaded & saved",
      record: newRecord,
    });
  } catch (error) {
    logger.error("uploadMedicalRecord failed", {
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
    if (String(patientId) !== String(patient._id) && !await canUserViewPatientVault({ userId: req.user._id, targetPatientId: patientId })) {
      return res.status(403).json({ message: 'You do not have permission to view the selected patient records.' });
    }
    const record = await MedicalRecord.findOne({ _id: req.params.id, patient: String(patientId) === String(patient._id) ? patient._id : patientId });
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
  try {
    const { requestId } = req.params;
    const { status } = req.body; // 'Approved' or 'Rejected'

    if (!["Approved", "Rejected"].includes(status)) {
      return res
        .status(400)
        .json({ message: "Status must be Approved or Rejected" });
    }

    const accessRequest = await MedicalRecordAccess.findById(
      requestId,
    ).populate({
      path: "doctor",
      populate: { path: "user", select: "firstName lastName" },
    });

    if (!accessRequest) {
      return res.status(404).json({ message: "Access request not found" });
    }

    // Ownership check: ensure the logged-in patient owns this access request
    const patient = await Patient.findOne({ user: req.user._id });
    if (
      !patient ||
      accessRequest.patient.toString() !== patient._id.toString()
    ) {
      return res
        .status(403)
        .json({
          message:
            "Forbidden: You can only respond to your own access requests.",
        });
    }

    // Update status
    accessRequest.status = status;
    accessRequest.respondedAt = new Date();
    await accessRequest.save();

    // Notify the doctor
    await Notification.create({
      recipient: accessRequest.doctor.user._id,
      message: `Your request to access patient records has been ${status}.`,
      type: "RecordAccessResponse",
      relatedId: accessRequest._id,
    });

    // Log the action
    await AuditLog.create({
      action: `PATIENT_${status.toUpperCase()}_ACCESS`,
      performedBy: req.user._id,
      targetPatient: accessRequest.patient,
      details: `Patient ${status.toLowerCase()} doctor's access request`,
    });

    res.json({ message: `Access request ${status}`, accessRequest });
  } catch (error) {
    logger.error("respondToAccessRequest failed", {
      userId: req.user?._id,
      requestId: req.params.requestId,
      error,
    });
    res.status(500).json({ message: clientMessage(error) });
  }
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
    const accessGrant = await AccessGrant.findOne({
      doctor: doctor._id,
      patient: patientId,
      status: "active",
      expiresAt: { $gt: new Date() },
      revokedAt: null,
    });
    if (!accessGrant) {
      return res
        .status(403)
        .json({ message: "No active, unexpired Vault access grant." });
    }

    const records = await MedicalRecord.find({
      patient: patientId,
      type: { $in: accessGrant.scope },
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
