import express from 'express';
import { 
  getPatientProfile, 
  getPatientById, 
  updatePatientProfile 
} from '../controllers/patient.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import { validateRequest } from '../middleware/validate.middleware.js';
import { grantFamilyAccessSchema, updateFamilyAccessSchema } from '../validations/rekhaBooking.validation.js';
import { allowFamilyBooking, grantPatientFamilyAccess, listPatientFamilyAccess, revokePatientFamilyAccess, updatePatientFamilyAccess } from '../controllers/patientFamilyAccess.controller.js';
import { requireRekhaIndexes } from '../middleware/rekhaReadiness.middleware.js';

const router = express.Router();
const requireActivePatient = (req, res, next) => {
  if (req.user?.isActive === false) return res.status(403).json({ message: 'Active Patient account required.' });
  next();
};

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

router.get('/family-access', protect, authorizeRoles('Patient'), requireActivePatient, requireRekhaIndexes, listPatientFamilyAccess);
router.post('/family-access', protect, authorizeRoles('Patient'), requireActivePatient, requireRekhaIndexes, validateRequest(grantFamilyAccessSchema), grantPatientFamilyAccess);
router.put('/family-access/:accessId', protect, authorizeRoles('Patient'), requireActivePatient, requireRekhaIndexes, validateRequest(updateFamilyAccessSchema), updatePatientFamilyAccess);
router.post('/family-connections/:patientId/allow-booking', protect, authorizeRoles('Patient'), requireActivePatient, requireRekhaIndexes, allowFamilyBooking);
router.delete('/family-access/:accessId', protect, authorizeRoles('Patient'), requireActivePatient, requireRekhaIndexes, revokePatientFamilyAccess);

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
