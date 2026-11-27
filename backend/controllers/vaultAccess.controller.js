import mongoose from "mongoose";
import Patient from "../models/Patient.js";
import Doctor from "../models/Doctor.js";
import MedicalRecord from "../models/MedicalRecord.js";
import AccessGrant from "../models/AccessGrant.js";
import AuditLog from "../models/AuditLog.js";
import Notification from "../models/Notification.js";
import storage from "../adapters/storage/index.js";
import logger from "../utils/logger.js";

const RECORD_TYPES = [
  "Report",
  "Prescription",
  "Lab",
  "Discharge",
  "Bill",
  "Photo",
];
const activeGrantFilter = (doctor, patient) => ({
  doctor,
  patient,
  status: "active",
  expiresAt: { $gt: new Date() },
  revokedAt: null,
});
const getDoctor = (userId) => Doctor.findOne({ user: userId });
const getPatient = (userId) => Patient.findOne({ user: userId });
const audit = (req, action, patientId, recordId, details) =>
  AuditLog.create({
    action,
    performedBy: req.user._id,
    targetPatient: patientId,
    ...(recordId ? { recordId } : {}),
    details: `${details} IP=${req.ip || req.socket?.remoteAddress || "unknown"}`,
  });

export const createVaultAccessRequest = async (req, res) => {
  try {
    const { patientId, scope, days } = req.body;
    if (!mongoose.isValidObjectId(patientId))
      return res.status(400).json({ message: "Valid patientId is required." });
    if (
      !Array.isArray(scope) ||
      !scope.length ||
      scope.some((item) => !RECORD_TYPES.includes(item))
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
    const [doctor, patient] = await Promise.all([
      getDoctor(req.user._id),
      Patient.findById(patientId),
    ]);
    if (!doctor)
      return res.status(404).json({ message: "Doctor profile not found." });
    if (!patient)
      return res.status(404).json({ message: "Patient not found." });
    const existing = await AccessGrant.findOne({
      doctor: doctor._id,
      patient: patient._id,
      status: "pending",
    });
    if (existing)
      return res
        .status(409)
        .json({ message: "An access request is already pending." });
    const active = await AccessGrant.findOne(
      activeGrantFilter(doctor._id, patient._id),
    );
    if (active)
      return res
        .status(409)
        .json({ message: "You already have active access to this patient." });
    const grant = await AccessGrant.create({
      doctor: doctor._id,
      patient: patient._id,
      scope: [...new Set(scope)],
      requestedDays,
      status: "pending",
    });
    await Notification.create({
      recipient: patient.user,
      message:
        "A doctor has requested access to selected Vault records. Review the request in Vault Access.",
      type: "RecordAccessRequest",
      relatedId: grant._id,
    });
    await audit(
      req,
      "VAULT_ACCESS_REQUESTED",
      patient._id,
      null,
      `Doctor requested ${grant.scope.join(", ")} for ${requestedDays} days.`,
    );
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
    if (!patient)
      return res.status(404).json({ message: "Patient profile not found." });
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
        : grant,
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
    if (!mongoose.isValidObjectId(id))
      return res.status(400).json({ message: "Invalid request ID." });
    if (!["approve", "deny"].includes(decision))
      return res
        .status(400)
        .json({ message: "decision must be approve or deny." });
    const patient = await getPatient(req.user._id);
    if (!patient)
      return res.status(404).json({ message: "Patient profile not found." });
    const grant = await AccessGrant.findOne({
      _id: id,
      patient: patient._id,
      status: "pending",
    }).populate({
      path: "doctor",
      populate: { path: "user", select: "firstName lastName" },
    });
    if (!grant)
      return res
        .status(404)
        .json({ message: "Pending access request not found." });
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
          (v) => !RECORD_TYPES.includes(v) || !grant.scope.includes(v),
        )
      ) {
        return res
          .status(400)
          .json({
            message:
              "Approved scope must be a non-empty subset of the requested scope.",
          });
      }
      if (
        !Number.isInteger(approvedDays) ||
        approvedDays < 1 ||
        approvedDays > grant.requestedDays
      ) {
        return res
          .status(400)
          .json({
            message:
              "Expiry must be between 1 day and the number of days requested.",
          });
      }
      grant.scope = [...new Set(approvedScope)];
      grant.expiresAt = new Date(
        Date.now() + approvedDays * 24 * 60 * 60 * 1000,
      );
      grant.status = "active";
      grant.respondedAt = new Date();
    }
    await grant.save();
    await Notification.create({
      recipient: grant.doctor.user._id,
      message: `Your Vault access request was ${grant.status}.`,
      type: "RecordAccessResponse",
      relatedId: grant._id,
    });
    await audit(
      req,
      decision === "approve" ? "VAULT_ACCESS_APPROVED" : "VAULT_ACCESS_DENIED",
      patient._id,
      null,
      `Patient ${grant.status} request ${grant._id}.`,
    );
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
    if (!mongoose.isValidObjectId(req.params.id))
      return res.status(400).json({ message: "Invalid grant ID." });
    const patient = await getPatient(req.user._id);
    if (!patient)
      return res.status(404).json({ message: "Patient profile not found." });
    const grant = await AccessGrant.findOne({
      _id: req.params.id,
      patient: patient._id,
      status: "active",
    });
    if (!grant)
      return res
        .status(404)
        .json({ message: "Active access grant not found." });
    grant.status = "revoked";
    grant.revokedAt = new Date();
    await grant.save();
    await audit(
      req,
      "VAULT_ACCESS_REVOKED",
      patient._id,
      null,
      `Patient revoked grant ${grant._id}.`,
    );
    return res.json({ message: "Doctor access revoked." });
  } catch (error) {
    logger.error("revokeVaultAccess failed", { userId: req.user?._id, error });
    return res.status(500).json({ message: "Unable to revoke access." });
  }
};

export const getDoctorVaultPatients = async (req, res) => {
  try {
    const doctor = await getDoctor(req.user._id);
    if (!doctor)
      return res.status(404).json({ message: "Doctor profile not found." });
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

export const getDoctorPatientVaultRecords = async (req, res) => {
  try {
    const { patientId } = req.params;
    if (!mongoose.isValidObjectId(patientId))
      return res.status(400).json({ message: "Invalid patient ID." });
    const doctor = await getDoctor(req.user._id);
    if (!doctor)
      return res.status(404).json({ message: "Doctor profile not found." });
    const grant = await AccessGrant.findOne(
      activeGrantFilter(doctor._id, patientId),
    );
    if (!grant)
      return res
        .status(403)
        .json({
          message:
            "No active Vault access grant. Access may have expired or been revoked.",
        });
    const records = await MedicalRecord.find({
      patient: patientId,
      type: { $in: grant.scope },
      fileKey: { $exists: true, $ne: "" },
    })
      .sort({ createdAt: -1 })
      .lean();
    const responseRecords = [];
    for (const record of records) {
      const downloadUrl = await storage.getUrl(record.fileKey, 300);
      await audit(
        req,
        "RECORD_READ",
        patientId,
        record._id,
        "Doctor read Vault record.",
      );
      responseRecords.push({
        _id: record._id,
        type: record.type,
        source: record.source,
        createdAt: record.createdAt,
        downloadUrl,
        downloadUrlExpiresIn: 300,
      });
    }
    return res.json({
      records: responseRecords,
      scope: grant.scope,
      expiresAt: grant.expiresAt,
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
