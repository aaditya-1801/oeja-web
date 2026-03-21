import express from 'express';
import { 
  getPendingApprovals, 
  approvePartner 
} from '../controllers/admin.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';

const router = express.Router();

// ALL routes in this file require the user to be logged in AND be an Admin
router.use(protect);
router.use(authorizeRoles('Admin'));

/**
 * @route   GET /api/admin/pending-approvals
 * @desc    Get all users (Partners) with a 'Pending' status
 * @access  Private (Admin only)
 */
router.get('/pending-approvals', getPendingApprovals);

/**
 * @route   PUT /api/admin/approve-partner/:id
 * @desc    Change a user's status from 'Pending' to 'Approved'
 * @access  Private (Admin only)
 */
router.put('/approve-partner/:id', approvePartner);

export default router;