import express from "express";

import { protect } from "../middleware/auth.middleware.js";
import { authorizeRoles } from "../middleware/role.middleware.js";
import { createShareLink } from "../controllers/vaultShare.controller.js";

import {
  createUploadUrl,
  createRecord,
  getPatientRecords,
  downloadRecord,
  deleteRecord,
} from "../controllers/vault.controller.js";
import {
  createVaultAccessRequest,
  getPatientVaultAccess,
  respondVaultAccessRequest,
  revokeVaultAccess,
  getDoctorVaultPatients,
  getDoctorPatientVaultRecords,
} from "../controllers/vaultAccess.controller.js";

const router = express.Router();

//  patient-controlled, scoped and time-limited doctor access
router.post(
  "/access-requests",
  protect,
  authorizeRoles("Doctor"),
  createVaultAccessRequest,
);
router.get(
  "/access-requests",
  protect,
  authorizeRoles("Patient"),
  getPatientVaultAccess,
);
router.put(
  "/access-requests/:id",
  protect,
  authorizeRoles("Patient"),
  respondVaultAccessRequest,
);
router.delete(
  "/access-grants/:id",
  protect,
  authorizeRoles("Patient"),
  revokeVaultAccess,
);
router.get(
  "/doctor/patients",
  protect,
  authorizeRoles("Doctor"),
  getDoctorVaultPatients,
);
router.get(
  "/patients/:patientId/records",
  protect,
  authorizeRoles("Doctor"),
  getDoctorPatientVaultRecords,
);

// Generate a signed upload URL
router.post(
  "/records/upload-url",
  protect,
  authorizeRoles("Patient"),
  createUploadUrl,
);

router.post("/records", protect, authorizeRoles("Patient"), createRecord);

// Get logged-in patient's Vault records
router.get("/records", protect, authorizeRoles("Patient"), getPatientRecords);

// Generate a temporary download URL
router.get(
  "/records/:id/download",
  protect,
  authorizeRoles("Patient"),
  downloadRecord,
);

// 4 : patient creates a secure link for selected Vault records
router.post(
  "/share-links",
  protect,
  authorizeRoles('Patient'),
  actingFor,
  requirePermission('manageProfile'),
  createUploadUrl
  createShareLink,
);


router.delete("/records/:id", protect, authorizeRoles("Patient"), deleteRecord);

export default router;
