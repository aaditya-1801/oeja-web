import express from "express";
import { protect } from "../middleware/auth.middleware.js";
import { authorizeRoles } from "../middleware/role.middleware.js";
import {
  requireVaultConsent,
  requireVaultPlan,
} from "../middleware/vaultGuard.middleware.js";
import {
  createShareLink,
  listShareLinks,
  revokeShareLink,
} from "../controllers/vaultShare.controller.js";
import {
  activateVaultPlan,
  createRecord,
  createUploadUrl,
  createVaultPlanCheckoutOrder,
  deleteRecord,
  downloadRecord,
  previewRecord,
  exportVaultZip,
  getEmergencySummaryCard,
  getPatientRecords,
  getVaultConsents,
  getVaultLabTrends,
  getVaultOverview,
  getVaultPlans,
  handleLocalObjectGet,
  handleLocalObjectPut,
  simulateGracePeriodForLocalTesting,
  triggerRecordOcr,
  updateRecordExtractedValues,
  updateVaultConsent,
} from "../controllers/vault.controller.js";
import {
  createVaultAccessRequest,
  downloadDoctorPatientVaultRecord,
  getDoctorPatientVaultRecords,
  getDoctorVaultAccessStatus,
  getDoctorMedicalHistory,
  previewDoctorMedicalRecord,
  getDoctorVaultPatients,
  getPatientVaultAccess,
  getPatientVaultAuditLogs,
  respondVaultAccessRequest,
  revokeVaultAccess,
} from "../controllers/vaultAccess.controller.js";

const router = express.Router();

// Local signed private object endpoints (HMAC-signed 5-min tokens, used when VAULT_STORAGE_MODE=local)
router.put(
  "/local-object/:token",
  express.raw({
    type: ["application/pdf", "image/jpeg", "image/png", "application/octet-stream"],
    limit: "16mb",
  }),
  handleLocalObjectPut
);
router.get("/local-object/:token", handleLocalObjectGet);

// Vault overview, consents (vault_keep / abha_share), plans (₹199 / ₹499 + 60-day grace), emergency card & audit trail
router.get("/overview", protect, authorizeRoles("Patient"), getVaultOverview);
router.get("/consents", protect, authorizeRoles("Patient"), getVaultConsents);
router.post("/consents", protect, authorizeRoles("Patient"), updateVaultConsent);
router.get("/plans", protect, authorizeRoles("Patient"), getVaultPlans);
router.post(
  "/plans/order",
  protect,
  authorizeRoles("Patient"),
  createVaultPlanCheckoutOrder
);
router.post(
  "/plans/activate",
  protect,
  authorizeRoles("Patient"),
  activateVaultPlan
);
router.post(
  "/plans/simulate-grace",
  protect,
  authorizeRoles("Patient"),
  simulateGracePeriodForLocalTesting
);
router.get(
  "/emergency-card",
  protect,
  authorizeRoles("Patient"),
  getEmergencySummaryCard
);
router.get(
  "/audit-logs",
  protect,
  authorizeRoles("Patient"),
  getPatientVaultAuditLogs
);
router.get(
  "/lab-trends",
  protect,
  authorizeRoles("Patient"),
  getVaultLabTrends
);
router.get(
  "/export",
  protect,
  authorizeRoles("Patient"),
  requireVaultPlan({ allowGraceReadOnly: true }),
  exportVaultZip
);

// Patient-controlled, scoped and time-limited Doctor Access
router.post(
  "/access-requests",
  protect,
  authorizeRoles("Doctor"),
  createVaultAccessRequest
);
router.get(
  "/access-requests",
  protect,
  authorizeRoles("Patient"),
  getPatientVaultAccess
);
router.put(
  "/access-requests/:id",
  protect,
  authorizeRoles("Patient"),
  respondVaultAccessRequest
);
router.delete(
  "/access-grants/:id",
  protect,
  authorizeRoles("Patient"),
  revokeVaultAccess
);
router.get(
  "/doctor/patients",
  protect,
  authorizeRoles("Doctor"),
  getDoctorVaultPatients
);
router.get(
  "/patients/:patientId/records",
  protect,
  authorizeRoles("Doctor"),
  getDoctorPatientVaultRecords
);
router.get(
  "/patients/:patientId/records/:recordId/download",
  protect,
  authorizeRoles("Doctor"),
  downloadDoctorPatientVaultRecord
);

router.get("/patients/:patientId/access", protect, authorizeRoles("Doctor"), getDoctorVaultAccessStatus);
router.get("/patients/:patientId/medical-records", protect, authorizeRoles("Doctor"), getDoctorMedicalHistory);
router.get("/patients/:patientId/records/:recordId/content", protect, authorizeRoles("Doctor"), previewDoctorMedicalRecord);

// Core private record upload & management (requires vault_keep consent + active family plan for writes)
router.post(
  "/records/upload-url",
  protect,
  authorizeRoles("Patient"),
  requireVaultConsent("vault_keep"),
  requireVaultPlan({ allowGraceReadOnly: false }),
  createUploadUrl
);
router.post(
  "/records",
  protect,
  authorizeRoles("Patient"),
  requireVaultConsent("vault_keep"),
  requireVaultPlan({ allowGraceReadOnly: false }),
  createRecord
);

// List, 5-minute temporary download, OCR & delete
router.get("/records", protect, authorizeRoles("Patient"), getPatientRecords);
router.get(
  "/records/:id/download",
  protect,
  authorizeRoles("Patient"),
  requireVaultPlan({ allowGraceReadOnly: true }),
  downloadRecord
);
router.get(
  "/records/:id/content",
  protect,
  authorizeRoles("Patient"),
  requireVaultPlan({ allowGraceReadOnly: true }),
  previewRecord
);
router.post(
  "/records/:id/ocr",
  protect,
  authorizeRoles("Patient"),
  triggerRecordOcr
);
router.put(
  "/records/:id/extracted-values",
  protect,
  authorizeRoles("Patient"),
  updateRecordExtractedValues
);
router.delete("/records/:id", protect, authorizeRoles("Patient"), deleteRecord);

// OTP-protected Share Links (create, list, revoke)
router.get("/share-links", protect, authorizeRoles("Patient"), listShareLinks);
router.post(
  "/share-links",
  protect,
  authorizeRoles("Patient"),
  requireVaultPlan({ allowGraceReadOnly: true }),
  createShareLink
);
router.delete(
  "/share-links/:id",
  protect,
  authorizeRoles("Patient"),
  revokeShareLink
);

export default router;
