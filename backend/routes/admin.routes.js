import express from 'express';
import {
  getPendingApprovals,
  approvePartner,
  rejectPartner,
  getPendingDoctors,
  getPendingDoctorDetails,
  approveDoctor,
  rejectDoctor,
  getApprovedDoctors,
} from '../controllers/admin.controller.js';
import { listApprovedUsers, updateUserAccess } from '../controllers/adminUserAccess.controller.js';
import { getActivePartner, listActivePartners, listDeactivatedPartners, updateActivePartner } from '../controllers/adminPartner.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import { validateRequest } from '../middleware/validate.middleware.js';
import {
  approveHelper,
  getHelperDocumentReadUrl,
  getHelperForReview,
  listHelpersForReview,
  rejectHelper,
  updateHelperApprovedServices,
  updateHelperHeroBadge,
} from '../controllers/adminHelper.controller.js';
import { helperApprovalSchema, helperHeroSchema, helperRejectionSchema } from '../validations/helper.validation.js';
import { createHospital, listHospitalsForAdmin, updateHospital } from '../controllers/hospital.controller.js';
import { createHospitalSchema, updateHospitalSchema } from '../validations/hospital.validation.js';
import { requireRekhaIndexes } from '../middleware/rekhaReadiness.middleware.js';
import rekhaPricingRoutes from './rekhaPricing.routes.js';
import { listAdminRekhaBookings } from '../controllers/adminRekhaBooking.controller.js';
import { listAdminRekhaRefunds } from '../controllers/adminRekhaRefund.controller.js';
import {
  createAdminWorkerPayout,
  getAdminRekhaLiveDesk,
  handleAdminEmergencyUpdate,
  listAdminInsuranceClaims,
  listAdminRekhaComplaints,
  listAdminRekhaEmergencies,
  listAdminWorkerPayouts,
  markAdminWorkerPayoutPaid,
  resolveAdminRekhaComplaint,
  updateAdminInsuranceClaim,
} from '../controllers/rekhaOperations.controller.js';
import { requirePaymentInfrastructureReady } from '../middleware/paymentReadiness.middleware.js';

const router = express.Router();

router.use(protect);
router.use(authorizeRoles('Admin'));
const requireActiveAdmin = (req, res, next) => {
  if (req.user?.isActive === false) return res.status(403).json({ message: 'Active Admin account required.' });
  next();
};

// ============================================
// PARTNER VERIFICATION ROUTES
// ============================================
router.get('/users', requireActiveAdmin, listApprovedUsers);
router.put('/users/:userId/access', requireActiveAdmin, updateUserAccess);
router.get('/pending-approvals', getPendingApprovals);
router.get('/partners/active', requireActiveAdmin, listActivePartners);
router.get('/partners/deactivated', requireActiveAdmin, listDeactivatedPartners);
router.get('/partners/active/:id', requireActiveAdmin, getActivePartner);
router.patch('/partners/active/:id', requireActiveAdmin, updateActivePartner);
router.put('/approve-partner/:id', approvePartner);
router.put('/reject-partner/:id', rejectPartner);

// ============================================
// DOCTOR VERIFICATION ROUTES
// ============================================
router.get('/pending-doctors', getPendingDoctors);
router.get('/pending-doctors/:doctorId', getPendingDoctorDetails);
router.put('/approve-doctor/:doctorId', approveDoctor);
router.put('/reject-doctor/:doctorId', rejectDoctor);
router.get('/doctors/approved', getApprovedDoctors);

// ============================================
// REKHA HELPER VERIFICATION, SERVICES & HERO BADGES
// ============================================
router.get('/rekha-helpers', listHelpersForReview);
router.get('/rekha-helpers/:helperId', getHelperForReview);
router.get('/rekha-helpers/:helperId/documents/:documentType', getHelperDocumentReadUrl);
router.put('/rekha-helpers/:helperId/approve', validateRequest(helperApprovalSchema), approveHelper);
router.put('/rekha-helpers/:helperId/services', updateHelperApprovedServices);
router.put('/rekha-helpers/:helperId/hero', validateRequest(helperHeroSchema), updateHelperHeroBadge);
router.put('/rekha-helpers/:helperId/reject', validateRequest(helperRejectionSchema), rejectHelper);

// ============================================
// REKHA OPS & SAFETY DESK (Live Trips, Emergencies, Complaints, Claims, Payouts)
// ============================================
router.get('/rekha-live-desk', requireActiveAdmin, getAdminRekhaLiveDesk);
router.get('/rekha-emergencies', requireActiveAdmin, listAdminRekhaEmergencies);
router.put('/rekha-emergencies/:incidentId', requireActiveAdmin, handleAdminEmergencyUpdate);
router.get('/rekha-complaints', requireActiveAdmin, listAdminRekhaComplaints);
router.put('/rekha-complaints/:complaintId', requireActiveAdmin, resolveAdminRekhaComplaint);
router.get('/rekha-insurance-claims', requireActiveAdmin, listAdminInsuranceClaims);
router.put('/rekha-insurance-claims/:claimId', requireActiveAdmin, updateAdminInsuranceClaim);
router.get('/rekha-payouts', requireActiveAdmin, listAdminWorkerPayouts);
router.post('/rekha-payouts', requireActiveAdmin, createAdminWorkerPayout);
router.put('/rekha-payouts/:payoutId/paid', requireActiveAdmin, markAdminWorkerPayoutPaid);

// Rekha hospital operations are separate from Partner organization approval.
router.get('/rekha-hospitals', requireActiveAdmin, requireRekhaIndexes, listHospitalsForAdmin);
router.get('/rekha-bookings', requireActiveAdmin, requireRekhaIndexes, listAdminRekhaBookings);
router.get('/rekha-refunds', requireActiveAdmin, requirePaymentInfrastructureReady, listAdminRekhaRefunds);
router.post('/rekha-hospitals', requireActiveAdmin, requireRekhaIndexes, validateRequest(createHospitalSchema), createHospital);
router.put('/rekha-hospitals/:hospitalId', requireActiveAdmin, requireRekhaIndexes, validateRequest(updateHospitalSchema), updateHospital);
router.use('/rekha', rekhaPricingRoutes);

export default router;
