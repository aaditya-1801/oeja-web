import express from 'express';
import { 
  getDoctorProfile, 
  getAllDoctors, 
  getMyPatients,
  getDoctorSchedule,     
  updateDoctorSchedule,
  updateDoctorProfile,    // <-- ADD THIS IMPORT
  toggleOnlineStatus
} from '../controllers/doctor.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';

const router = express.Router();

/**
 * @route   GET /api/doctors/my-patients
 * @desc    Get unique list of patients for the logged-in doctor
 * @access  Private (Doctor only)
 */
router.get(
  '/my-patients', 
  protect, 
  authorizeRoles('Doctor'), 
  getMyPatients
);

/**
 * @route   GET /api/doctors/profile
 * @desc    Get own profile for the logged-in doctor
 * @access  Private (Doctor only)
 */
router.get(
  '/profile', 
  protect, 
  authorizeRoles('Doctor'), 
  getDoctorProfile
);

/**
 * @route   PUT /api/doctors/profile
 * @desc    Update professional details (designation, hospital, etc.)
 * @access  Private (Doctor only)
 */
router.put(
  '/profile', 
  protect,
  authorizeRoles('Doctor'), 
  updateDoctorProfile
);

// ---> SCHEDULING ROUTES <---

/**
 * @route   GET /api/doctors/schedule
 * @desc    Get logged-in doctor's schedule/availability
 * @access  Private (Doctor only)
 */
router.get(
  '/schedule', 
  protect, 
  authorizeRoles('Doctor'), 
  getDoctorSchedule
);

/**
 * @route   PUT /api/doctors/schedule
 * @desc    Update logged-in doctor's schedule/availability
 * @access  Private (Doctor only)
 */
router.put(
  '/schedule', 
  protect, 
  authorizeRoles('Doctor'), 
  updateDoctorSchedule
);

// ----------------------------------

/**
 * @route   GET /api/doctors
 * @desc    Get all doctors (used by Patients during booking)
 * @access  Private
 */
router.get(
  '/', 
  protect, 
  getAllDoctors
);

/** 
 * @route PUT /api/doctors/online-status
 * @desc Update doctor's online status (for telemedicine)
 * @access Private (Doctor only)
 */
router.put(
  '/online-status',
  protect,
  toggleOnlineStatus
)

export default router;