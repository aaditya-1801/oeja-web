import mongoose from "mongoose";
import Patient from "../models/Patient.js";
import Doctor from "../models/Doctor.js";
import MedicalRecord from "../models/MedicalRecord.js";
import Appointment from "../models/Appointment.js";
import Prescription from "../models/Prescription.js";
import { ACCESS_ELIGIBLE_APPOINTMENT_STATUSES } from "./medicalRecord.controller.js";
import { sendStoredMedicalDocument } from "../utils/recordDocument.js";
import AccessGrant from "../models/AccessGrant.js";
import AuditLog from "../models/AuditLog.js";
import Notification from "../models/Notification.js";
import storage from "../adapters/storage/index.js";
import logger from "../utils/logger.js";
import { VAULT_RECORD_TYPES, VAULT_SIGNED_URL_TTL_SECONDS } from "../constants/vault.js";
import { recordVaultAudit } from "../utils/vaultFileSecurity.js";

const activeGrantFilter = (doctor, patient) => ({
  doctor,
  patient,
  status: "active",
  expiresAt: { $gt: new Date() },
  revokedAt: null,
});

const getDoctor = (userId) => Doctor.findOne({ user: userId });
const getPatient = (userId) => Patient.findOne({ user: userId });

export const createVaultAccessRequest = async (req, res) => {
  try {
    const { patientId, scope, days, reason = "" } = req.body;
    if (!mongoose.isValidObjectId(patientId)) {
      return res.status(400).json({ message: "Valid patientId is required." });
    }
    if (
      !Array.isArray(scope) ||
      !scope.length ||
      scope.some((item) => !VAULT_RECORD_TYPES.includes(item))
    ) {
      return res
        .status(400)
        .json({ message: "Choose one or more valid record types in scope." });
    }
    const requestedDays = Number(days);
    if (
      !Number.isInteger(requestedDays) ||
      requestedDays < 1 ||
      requestedDays > 365
    ) {
      return res
        .status(400)
        .json({ message: "days must be between 1 and 365." });
    }
    const cleanReason = String(reason || "").trim().slice(0, 500);

    const [doctor, patient] = await Promise.all([
      getDoctor(req.user._id),
      Patient.findById(patientId),
    ]);
    if (!doctor) {
      return res.status(404).json({ message: "Doctor profile not found." });
    }
    if (!patient) {
      return res.status(404).json({ message: "Patient not found." });
    }

    const appointment = await Appointment.exists({ doctor: doctor._id, patient: patient._id, status: { $in: ACCESS_ELIGIBLE_APPOINTMENT_STATUSES } });
    if (!appointment) return res.status(403).json({ message: "Vault access can only be requested for a patient with an eligible consultation." });

    const existing = await AccessGrant.findOne({
      doctor: doctor._id,
      patient: patient._id,
      status: "pending",
    });
    if (existing) {
      return res
        .status(409)
        .json({ message: "An access request is already pending." });
    }
    const active = await AccessGrant.findOne(
      activeGrantFilter(doctor._id, patient._id)
    );
    if (active) {
      return res
        .status(409)
        .json({ message: "You already have active access to this patient." });
    }

    const grant = await AccessGrant.create({
      doctor: doctor._id,
      patient: patient._id,
      scope: [...new Set(scope)],
      requestedDays,
      reason: cleanReason,
      status: "pending",
    });

    await Notification.create({
      recipient: patient.user,
      message:
        "A doctor has requested access to selected Vault records. Review the request in Oeja Vault.",
      type: "RecordAccessRequest",
      relatedId: grant._id,
    });

    await recordVaultAudit({
      req,
      action: "VAULT_ACCESS_REQUESTED",
      targetPatient: patient._id,
      details: `Doctor requested ${grant.scope.join(", ")} for ${requestedDays} days.`,
      metadata: {
        grantId: grant._id,
        scope: grant.scope,
        requestedDays,
        hasReason: Boolean(cleanReason),
      },
    });

    return res
      .status(201)
      .json({ message: "Vault access request sent.", request: grant });
  } catch (error) {
    logger.error("createVaultAccessRequest failed", {
      userId: req.user?._id,
      error,
    });
    return res
      .status(500)
      .json({ message: "Unable to create Vault access request." });
  }
};

export const getPatientVaultAccess = async (req, res) => {
  try {
    const patient = await getPatient(req.user._id);
    if (!patient) {
      return res.status(404).json({ message: "Patient profile not found." });
    }
    const grants = await AccessGrant.find({ patient: patient._id })
      .populate({
        path: "doctor",
        populate: { path: "user", select: "firstName lastName email" },
      })
      .sort({ createdAt: -1 })
      .lean();

    const now = new Date();
    const normalized = grants.map((grant) =>
      grant.status === "active" && grant.expiresAt <= now
        ? { ...grant, status: "expired" }
        : grant
    );

    return res.json({
      requests: normalized.filter((g) => g.status === "pending"),
      grants: normalized.filter((g) => g.status !== "pending"),
    });
  } catch (error) {
    logger.error("getPatientVaultAccess failed", {
      userId: req.user?._id,
      error,
    });
    return res
      .status(500)
      .json({ message: "Unable to load Vault access information." });
  }
};

export const respondVaultAccessRequest = async (req, res) => {
  try {
    const { id } = req.params;
    const { decision, scope, days } = req.body;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: "Invalid request ID." });
    }
    if (!["approve", "deny"].includes(decision)) {
      return res
        .status(400)
        .json({ message: "decision must be approve or deny." });
    }
    const patient = await getPatient(req.user._id);
    if (!patient) {
      return res.status(404).json({ message: "Patient profile not found." });
    }
    const grant = await AccessGrant.findOne({
      _id: id,
      patient: patient._id,
      status: "pending",
    }).populate({
      path: "doctor",
      populate: { path: "user", select: "firstName lastName" },
    });
    if (!grant) {
      return res
        .status(404)
        .json({ message: "Pending access request not found." });
    }

    if (decision === "deny") {
      grant.status = "denied";
      grant.respondedAt = new Date();
    } else {
      const approvedScope = scope === undefined ? grant.scope : scope;
      const approvedDays =
        days === undefined ? grant.requestedDays : Number(days);
      if (
        !Array.isArray(approvedScope) ||
        !approvedScope.length ||
        approvedScope.some(
          (v) => !VAULT_RECORD_TYPES.includes(v) || !grant.scope.includes(v)
        )
      ) {
        return res.status(400).json({
          message:
            "Approved scope must be a non-empty subset of the requested scope.",
        });
      }
      if (
        !Number.isInteger(approvedDays) ||
        approvedDays < 1 ||
        approvedDays > grant.requestedDays
      ) {
        return res.status(400).json({
          message:
            "Expiry must be between 1 day and the number of days requested.",
        });
      }
      grant.scope = [...new Set(approvedScope)];
      grant.expiresAt = new Date(
        Date.now() + approvedDays * 24 * 60 * 60 * 1000
      );
      grant.status = "active";
      grant.respondedAt = new Date();
    }
    await grant.save();

    if (grant.doctor?.user?._id) {
      await Notification.create({
        recipient: grant.doctor.user._id,
        message: `Your Vault access request was ${grant.status}.`,
        type: "RecordAccessResponse",
        relatedId: grant._id,
      });
    }

    await recordVaultAudit({
      req,
      action:
        decision === "approve" ? "VAULT_ACCESS_APPROVED" : "VAULT_ACCESS_DENIED",
      targetPatient: patient._id,
      details: `Patient ${grant.status} doctor access request.`,
      metadata: {
        grantId: grant._id,
        scope: grant.scope,
        expiresAt: grant.expiresAt,
      },
    });

    return res.json({ message: `Access request ${grant.status}.`, grant });
  } catch (error) {
    logger.error("respondVaultAccessRequest failed", {
      userId: req.user?._id,
      requestId: req.params.id,
      error,
    });
    return res
      .status(500)
      .json({ message: "Unable to respond to access request." });
  }
};

export const revokeVaultAccess = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid grant ID." });
    }
    const patient = await getPatient(req.user._id);
    if (!patient) {
      return res.status(404).json({ message: "Patient profile not found." });
    }
    const grant = await AccessGrant.findOne({
      _id: req.params.id,
      patient: patient._id,
      status: "active",
    });
    if (!grant) {
      return res
        .status(404)
        .json({ message: "Active access grant not found." });
    }
    grant.status = "revoked";
    grant.revokedAt = new Date();
    await grant.save();

    await recordVaultAudit({
      req,
      action: "VAULT_ACCESS_REVOKED",
      targetPatient: patient._id,
      details: "Patient revoked doctor Vault access.",
      metadata: { grantId: grant._id },
    });

    return res.json({ message: "Doctor access revoked." });
  } catch (error) {
    logger.error("revokeVaultAccess failed", { userId: req.user?._id, error });
    return res.status(500).json({ message: "Unable to revoke access." });
  }
};

export const getDoctorVaultPatients = async (req, res) => {
  try {
    const doctor = await getDoctor(req.user._id);
    if (!doctor) {
      return res.status(404).json({ message: "Doctor profile not found." });
    }
    const grants = await AccessGrant.find({
      doctor: doctor._id,
      status: "active",
      expiresAt: { $gt: new Date() },
      revokedAt: null,
    })
      .populate({
        path: "patient",
        populate: { path: "user", select: "firstName lastName email" },
      })
      .sort({ updatedAt: -1 })
      .lean();

    return res.json({
      patients: grants.map((g) => ({
        grantId: g._id,
        patient: g.patient,
        scope: g.scope,
        reason: g.reason || "",
        expiresAt: g.expiresAt,
      })),
    });
  } catch (error) {
    logger.error("getDoctorVaultPatients failed", {
      userId: req.user?._id,
      error,
    });
    return res
      .status(500)
      .json({ message: "Unable to load accessible patients." });
  }
};

/**
 * Metadata-only listing (fixes N+1 pre-signing & ensures every file open is audited individually).
 */
export const getDoctorPatientVaultRecords = async (req, res) => {
  try {
    const { patientId } = req.params;
    if (!mongoose.isValidObjectId(patientId)) {
      return res.status(400).json({ message: "Invalid patient ID." });
    }
    const doctor = await getDoctor(req.user._id);
    if (!doctor) {
      return res.status(404).json({ message: "Doctor profile not found." });
    }
    const grant = await AccessGrant.findOne(
      activeGrantFilter(doctor._id, patientId)
    );
    if (!grant) {
      return res.status(403).json({
        message:
          "No active Vault access grant. Access may have expired or been revoked.",
      });
    }

    const records = await MedicalRecord.find({
      patient: patientId,
      type: { $in: grant.scope },
      fileKey: { $exists: true, $ne: "" },
    })
      .select(
        "_id title type source mimeType fileSize ocrStatus extractedValues tags abhaSync createdAt updatedAt"
      )
      .sort({ createdAt: -1 })
      .lean();

    await recordVaultAudit({
      req,
      action: "VAULT_LIST_VIEWED_BY_DOCTOR",
      targetPatient: patientId,
      details: `Doctor viewed Vault record list (${records.length} record(s) in scope).`,
      metadata: { grantId: grant._id, scope: grant.scope, count: records.length },
    });

    return res.json({
      records,
      scope: grant.scope,
      reason: grant.reason || "",
      expiresAt: grant.expiresAt,
      signedUrlTtlSeconds: VAULT_SIGNED_URL_TTL_SECONDS,
    });
  } catch (error) {
    logger.error("getDoctorPatientVaultRecords failed", {
      userId: req.user?._id,
      patientId: req.params.patientId,
      error,
    });
    return res
      .status(500)
      .json({ message: "Unable to fetch patient Vault records." });
  }
};

/**
 * On-demand 5-minute signed URL for a single record read by an authorized Doctor.
 * Every individual open writes a structured RECORD_READ audit log.
 */
export const downloadDoctorPatientVaultRecord = async (req, res) => {
  try {
    const { patientId, recordId } = req.params;
    if (!mongoose.isValidObjectId(patientId) || !mongoose.isValidObjectId(recordId)) {
      return res.status(400).json({ message: "Invalid patient or record ID." });
    }

    const doctor = await getDoctor(req.user._id);
    if (!doctor) {
      return res.status(404).json({ message: "Doctor profile not found." });
    }

    const grant = await AccessGrant.findOne(
      activeGrantFilter(doctor._id, patientId)
    );
    if (!grant) {
      return res.status(403).json({
        message:
          "No active Vault access grant. Access may have expired or been revoked.",
      });
    }

    const record = await MedicalRecord.findOne({
      _id: recordId,
      patient: patientId,
      type: { $in: grant.scope },
      fileKey: { $exists: true, $ne: "" },
    }).lean();

    if (!record) {
      return res.status(404).json({
        message: "Vault record not found or outside your approved scope.",
      });
    }

    const inline = req.query.inline === "true";
    const downloadUrl = await storage.getUrl(
      record.fileKey,
      VAULT_SIGNED_URL_TTL_SECONDS,
      {
        inline,
        filename: record.title || `${record.type}-${record._id}`,
        contentType: record.mimeType || undefined,
      }
    );

    await recordVaultAudit({
      req,
      action: "RECORD_READ",
      targetPatient: patientId,
      recordId: record._id,
      details: `Doctor opened Vault ${record.type} record (${record.title || record._id}).`,
      metadata: {
        grantId: grant._id,
        recordType: record.type,
        inline,
      },
    });

    return res.json({
      downloadUrl,
      expiresIn: VAULT_SIGNED_URL_TTL_SECONDS,
      recordId: record._id,
    });
  } catch (error) {
    logger.error("downloadDoctorPatientVaultRecord failed", {
      userId: req.user?._id,
      patientId: req.params.patientId,
      recordId: req.params.recordId,
      error,
    });
    return res
      .status(500)
      .json({ message: "Unable to generate temporary doctor view link." });
  }
};

/**
 * Patient-facing Audit Log ("Who Viewed My Vault").
 */
export const getPatientVaultAuditLogs = async (req, res) => {
  try {
    const patient = await getPatient(req.user._id);
    if (!patient) {
      return res.status(404).json({ message: "Patient profile not found." });
    }

    const limit = Math.min(Number(req.query.limit) || 50, 200);
    const logs = await AuditLog.find({ targetPatient: patient._id })
      .populate("performedBy", "firstName lastName role email")
      .populate("recordId", "title type source")
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();

    return res.json({
      count: logs.length,
      logs: logs.map((entry) => ({
        _id: entry._id,
        action: entry.action,
        actorRole: entry.actorRole || entry.performedBy?.role || "System",
        actorName: entry.performedBy
          ? `${entry.performedBy.firstName || ""} ${entry.performedBy.lastName || ""}`.trim()
          : entry.actorRole || "External / System",
        record: entry.recordId
          ? {
              _id: entry.recordId._id,
              title: entry.recordId.title,
              type: entry.recordId.type,
              source: entry.recordId.source,
            }
          : null,
        details: entry.details,
        metadata: entry.metadata || {},
        createdAt: entry.createdAt,
      })),
    });
  } catch (error) {
    logger.error("getPatientVaultAuditLogs failed", {
      userId: req.user?._id,
      error,
    });
    return res.status(500).json({ message: "Unable to load Vault audit logs." });
  }
};

// Mobile consultation access is always bound to one exact patient and one doctor.
const scopedMedicalRecords = (patientId, scope) => {
  const legacyTypes = [];
  if (scope.includes('Prescription')) legacyTypes.push('Prescription');
  if (scope.includes('Report')) legacyTypes.push('Uploaded Document', 'Visit Note');
  if (scope.includes('Lab')) legacyTypes.push('Lab Result');
  return { patient: patientId, $or: [
    { type: { $in: scope } },
    { type: null, recordType: { $in: legacyTypes } },
  ] };
};

export const getDoctorVaultAccessStatus = async (req, res) => {
  try {
    const { patientId } = req.params;
    if (!mongoose.isValidObjectId(patientId)) return res.status(400).json({ message: 'Invalid patient ID.' });
    const doctor = await getDoctor(req.user._id);
    if (!doctor) return res.status(404).json({ message: 'Doctor profile not found.' });
    const active = await AccessGrant.findOne(activeGrantFilter(doctor._id, patientId)).lean();
    if (active) return res.json({ status: 'active', scope: active.scope, expiresAt: active.expiresAt });
    const appointment = await Appointment.exists({ doctor: doctor._id, patient: patientId, status: { $in: ACCESS_ELIGIBLE_APPOINTMENT_STATUSES } });
    if (!appointment) return res.status(403).json({ message: 'No eligible consultation for this patient.' });
    const pending = await AccessGrant.findOne({ doctor: doctor._id, patient: patientId, status: 'pending' }).lean();
    if (pending) return res.json({ status: 'pending', scope: pending.scope, requestedDays: pending.requestedDays });
    const previous = await AccessGrant.findOne({ doctor: doctor._id, patient: patientId }).sort({ updatedAt: -1 }).lean();
    return res.json({ status: previous?.status === 'active' ? 'expired' : previous?.status || 'none' });
  } catch (error) {
    logger.error('Doctor Vault access status failed', { errorName: error.name });
    return res.status(500).json({ message: 'Unable to load Vault permission.' });
  }
};

export const getDoctorMedicalHistory = async (req, res) => {
  try {
    const { patientId } = req.params;
    if (!mongoose.isValidObjectId(patientId)) return res.status(400).json({ message: 'Invalid patient ID.' });
    const doctor = await getDoctor(req.user._id);
    if (!doctor) return res.status(404).json({ message: 'Doctor profile not found.' });
    const grant = await AccessGrant.findOne(activeGrantFilter(doctor._id, patientId));
    if (!grant) return res.status(403).json({ message: 'No active Vault access grant.' });
    const records = await MedicalRecord.find(scopedMedicalRecords(patientId, grant.scope))
      .select('_id title type recordType source originalFilename mimeType fileSize fileKey fileUrl diagnosis condition notes doctorNotes medications createdAt')
      .sort({ createdAt: -1 }).lean();
    let prescriptions = [];
    if (grant.scope.includes('Prescription')) {
      const patient = await Patient.findById(patientId).select('user').lean();
      if (!patient) return res.status(404).json({ message: 'Patient profile not found.' });
      // Older prescriptions can reference the same patient's User ID instead of Patient ID.
      const prescriptionPatientIds = [patientId, ...(patient.user ? [patient.user] : [])];
      prescriptions = await Prescription.find({ patient: { $in: prescriptionPatientIds } })
        .select('_id diagnosis medicines advice followUpDate createdAt').sort({ createdAt: -1 }).lean();
    }
    await recordVaultAudit({ req, action: 'VAULT_LIST_VIEWED_BY_DOCTOR', targetPatient: patientId,
      details: 'Doctor viewed approved medical history.', metadata: { grantId: grant._id, scope: grant.scope } });
    // The client needs only the presence of a file, not a cloud location or a storage key.
    return res.json({ records: records.map(({ fileKey, fileUrl, ...record }) => ({ ...record, hasDocument: Boolean(fileKey || fileUrl) })), prescriptions });
  } catch (error) {
    logger.error('Doctor medical history failed', { errorName: error.name });
    return res.status(500).json({ message: 'Unable to load approved medical history.' });
  }
};

export const previewDoctorMedicalRecord = async (req, res) => {
  try {
    const { patientId, recordId } = req.params;
    if (!mongoose.isValidObjectId(patientId) || !mongoose.isValidObjectId(recordId)) return res.status(400).json({ message: 'Invalid patient or record ID.' });
    const doctor = await getDoctor(req.user._id);
    if (!doctor) return res.status(404).json({ message: 'Doctor profile not found.' });
    const grant = await AccessGrant.findOne(activeGrantFilter(doctor._id, patientId));
    if (!grant) return res.status(403).json({ message: 'No active Vault access grant.' });
    const record = await MedicalRecord.findOne({ _id: recordId, ...scopedMedicalRecords(patientId, grant.scope) }).lean();
    if (!record || (!record.fileKey && !record.fileUrl)) return res.status(404).json({ message: 'Document not found within the approved scope.' });
    await recordVaultAudit({ req, action: 'RECORD_READ', targetPatient: patientId, recordId,
      details: 'Doctor opened an approved medical document.', metadata: { grantId: grant._id } });
    return await sendStoredMedicalDocument(res, record);
  } catch (error) {
    logger.error('Doctor medical document preview failed', { errorName: error.name });
    return res.status(500).json({ message: 'Unable to retrieve the medical document.' });
  }
};
