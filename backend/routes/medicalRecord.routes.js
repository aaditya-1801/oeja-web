import express from 'express';
import { 
  createMedicalRecord, 
  getPatientRecords,
  uploadMedicalRecord 
} from '../controllers/medicalRecord.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import upload from '../middleware/upload.js';

const router = express.Router();

/**
 * @route   POST /api/medical-records
 * @desc    Submit a new digital prescription
 * @access  Private (Doctor only)
 */
router.post(
  '/', 
  protect, 
  authorizeRoles('Doctor'), 
  createMedicalRecord
);

/**
 * @route   GET /api/medical-records/patient/:patientId
 * @desc    Get a patient's prescription history
 * @access  Private (Doctor, Patient, Admin)
 */
router.get(
  '/patient/:patientId', 
  protect, 
  authorizeRoles('Doctor', 'Patient', 'Admin'), 
  getPatientRecords
);

router.post(
  '/upload',
  protect,
  upload.single("file"),
  uploadMedicalRecord
);

export default router;