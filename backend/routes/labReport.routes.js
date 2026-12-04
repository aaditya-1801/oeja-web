import express from 'express';
import multer from 'multer';
import {
  createLabReport,
  getPatientReports,
  uploadPartnerLabToVault,
} from '../controllers/labReport.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import { VAULT_MAX_FILE_SIZE_BYTES } from '../constants/vault.js';

const router = express.Router();
const memoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: VAULT_MAX_FILE_SIZE_BYTES },
});

// Only Doctors and Partners can create lab reports
router.post('/', protect, authorizeRoles('Doctor', 'Partner'), createLabReport);

// Partner Lab / Doctor direct upload into patient's private Oeja Vault (triggers OCR + ABHA HealthDocumentRecord)
router.post(
  '/vault-upload',
  protect,
  authorizeRoles('Partner', 'Doctor'),
  memoryUpload.single('file'),
  uploadPartnerLabToVault
);

// Only the Patient themselves, their Doctor, or an Admin can view reports
router.get(
  '/patient/:patientId',
  protect,
  authorizeRoles('Doctor', 'Patient', 'Admin'),
  getPatientReports
);

export default router;
