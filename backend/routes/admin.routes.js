import express from 'express';
import { 
  getPendingApprovals, 
  approvePartner,
  rejectPartner,
  getPendingDoctors,
  getPendingDoctorDetails,
  approveDoctor,
  rejectDoctor,
  getApprovedDoctors
} from '../controllers/admin.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';

const router = express.Router();

router.use(protect);
router.use(authorizeRoles('Admin'));

// ============================================
// PARTNER VERIFICATION ROUTES
// ============================================
router.get('/pending-approvals', getPendingApprovals);
router.put('/approve-partner/:id', approvePartner);
router.put('/reject-partner/:id', rejectPartner); // <-- NEW

// ============================================
// DOCTOR VERIFICATION ROUTES
// ============================================
router.get('/pending-doctors', getPendingDoctors);
router.get('/pending-doctors/:doctorId', getPendingDoctorDetails);
router.put('/approve-doctor/:doctorId', approveDoctor);
router.put('/reject-doctor/:doctorId', rejectDoctor);
router.get('/doctors/approved', getApprovedDoctors);

export default router;