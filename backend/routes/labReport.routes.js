import express from 'express';
import { createLabReport, getPatientReports } from '../controllers/labReport.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';

const router = express.Router();

// Only Doctors and Partners can create lab reports
router.post('/', protect, authorizeRoles('Doctor', 'Partner'), createLabReport);
// Only the Patient themselves, their Doctor, or an Admin can view reports
router.get('/patient/:patientId', protect, authorizeRoles('Doctor', 'Patient', 'Admin'), getPatientReports);

export default router;