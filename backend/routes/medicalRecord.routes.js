import express from 'express';
import { 
  createMedicalRecord, 
  getPatientRecords,
  uploadMedicalRecord,
  requestAccess,
  respondToAccessRequest,
  getAccessRequests,
  getApprovedPatientRecords
} from '../controllers/medicalRecord.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import {
  actingFor,
  requirePermission,
  actingForIfPatient,
  requirePermissionIfPatient,
} from '../middleware/family.middleware.js';
import upload from '../middleware/upload.js';
import logger from '../utils/logger.js';
import upload, { cleanupUploadedFilesOnFailure, handleMulterError } from '../middleware/upload.js';

const router = express.Router();

// Create prescription (Doctor only)
router.post('/', protect, authorizeRoles('Doctor'), createMedicalRecord);

// Get patient records (Doctor, Patient, Admin).
// The patient branch honours the acting-family context; staff keep their own
// access-request checks. `*IfPatient` lets doctors/admins through untouched.
router.get(
  '/patient/:patientId',
  protect,
  authorizeRoles('Doctor', 'Patient', 'Admin'),
  actingForIfPatient,
  requirePermissionIfPatient('viewRecords'),
  getPatientRecords
);

// Patient uploads a record for themselves or an authorized dependent. The
// family context is resolved before multer buffers the file.
router.post('/upload', protect, authorizeRoles('Patient'), actingFor, requirePermission('manageProfile'), (req, res, next) => {
  upload.single("file")(req, res, (err) => {
    if (err) {
      logger.error('Upload error', { error: err });
      return res.status(500).json({ message: err.message });
    }
    next();
  });
}, uploadMedicalRecord);

// Doctor requests access to patient records
router.post('/request-access', protect, authorizeRoles('Doctor'), requestAccess);

// Patient approves or rejects access request (acting context: manageProfile)
router.put('/respond-access/:requestId', protect, authorizeRoles('Patient'), actingFor, requirePermission('manageProfile'), respondToAccessRequest);

// Patient gets all access requests (acting context: viewRecords)
router.get('/access-requests', protect, authorizeRoles('Patient'), actingFor, requirePermission('viewRecords'), getAccessRequests);

// Doctor views approved patient records
router.get('/approved/:patientId', protect, authorizeRoles('Doctor'), getApprovedPatientRecords);

export default router;
