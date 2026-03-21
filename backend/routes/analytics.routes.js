import express from 'express';
import { getAdminStats } from '../controllers/analytics.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';

const router = express.Router();

// Analytics are typically for Admin or Partner roles
router.get('/admin-stats', protect, authorizeRoles('Admin'), getAdminStats);

export default router;