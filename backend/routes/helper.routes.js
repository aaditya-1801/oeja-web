import express from 'express';
import {
  getMyHelperProfile,
  toggleMyHelperAvailability,
  updateMyHelperProfile,
  updateMyHelperServices,
} from '../controllers/helper.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import { requireApprovedHelper } from '../middleware/approvedHelper.middleware.js';
import { validateRequest } from '../middleware/validate.middleware.js';
import { helperProfileUpdateSchema, helperServicesUpdateSchema } from '../validations/helper.validation.js';
import {
  acceptRekhaAssignment,
  cancelAcceptedRekhaAssignment,
  declineRekhaAssignment,
  listAvailableRekhaAssignments,
  listMyRekhaAssignments,
  pushRekhaTripLocation,
  transitionRekhaVisit,
  verifyRekhaMeetingCode,
} from '../controllers/rekhaAssignment.controller.js';
import {
  getMyHelperEarnings,
  startShiftOverlap,
} from '../controllers/rekhaOperations.controller.js';
import { requireRekhaIndexes } from '../middleware/rekhaReadiness.middleware.js';

const router = express.Router();

router.use(protect, authorizeRoles('Helper'));
router.get('/me', getMyHelperProfile);
router.put('/me/profile', validateRequest(helperProfileUpdateSchema), updateMyHelperProfile);
router.put('/me/services', requireApprovedHelper, validateRequest(helperServicesUpdateSchema), updateMyHelperServices);
router.put('/me/availability', toggleMyHelperAvailability);
router.get('/me/earnings', getMyHelperEarnings);

router.use('/duty', requireApprovedHelper);
router.get('/jobs', requireApprovedHelper, requireRekhaIndexes, listAvailableRekhaAssignments);
router.post('/jobs/:bookingId/accept', requireApprovedHelper, requireRekhaIndexes, acceptRekhaAssignment);
router.post('/jobs/:bookingId/decline', requireApprovedHelper, requireRekhaIndexes, declineRekhaAssignment);
router.post('/jobs/:bookingId/cancel-accepted', requireApprovedHelper, requireRekhaIndexes, cancelAcceptedRekhaAssignment);
router.post('/jobs/:bookingId/meeting-code', requireApprovedHelper, requireRekhaIndexes, verifyRekhaMeetingCode);
router.post('/jobs/:bookingId/visit-status', requireApprovedHelper, requireRekhaIndexes, transitionRekhaVisit);
router.post('/jobs/:bookingId/location', requireApprovedHelper, pushRekhaTripLocation);
router.post('/jobs/:bookingId/shifts/start-overlap', requireApprovedHelper, startShiftOverlap);
router.get('/assignments', requireApprovedHelper, requireRekhaIndexes, listMyRekhaAssignments);

// Reuse this gate if duty/job routes are mounted on a different router.
export const approvedHelperDutyAccess = [protect, authorizeRoles('Helper'), requireApprovedHelper];

export default router;
