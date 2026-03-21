import express from 'express';
import { 
  getPatientProfile, 
  getPatientById, 
  updatePatientProfile 
} from '../controllers/patient.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';

const router = express.Router();

/**
 * @route   GET /api/patients/profile
 * @desc    Get logged-in patient's own profile
 * @access  Private (Patient only)
 */
router.get(
  '/profile', 
  protect, 
  authorizeRoles('Patient'), 
  getPatientProfile
);

/**
 * @route   PUT /api/patients/profile
 * @desc    Update patient's own profile (Medical History, Blood Group)
 * @access  Private (Patient only)
 */
router.put(
  '/profile', 
  protect, 
  authorizeRoles('Patient'), 
  updatePatientProfile
);

/**
 * @route   GET /api/patients/:id
 * @desc    Get a specific patient's details for a Doctor
 * @access  Private (Doctor, Admin)
 */
router.get(
  '/:id', 
  protect, 
  authorizeRoles('Doctor', 'Admin'), 
  getPatientById
);

export default router;