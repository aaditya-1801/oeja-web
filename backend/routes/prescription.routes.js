import express from 'express';
import { createPrescription, getPatientPrescriptions } from '../controllers/prescription.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';

const router = express.Router();

// Only Doctors can write prescriptions
router.post('/', protect, authorizeRoles('Doctor'), createPrescription);

// Patients and Doctors can view history
router.get('/history', protect, authorizeRoles('Patient', 'Doctor'), getPatientPrescriptions);

export default router;