import express from 'express';
import { 
  createMedicalRecord, 
  getPatientRecords 
} from '../controllers/medicalRecord.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';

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

export default router;