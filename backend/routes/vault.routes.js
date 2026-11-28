
import express from 'express';

import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import { actingFor, requirePermission } from '../middleware/family.middleware.js';
import { createUploadUrl } from '../controllers/vault.controller.js';

const router = express.Router();

// Generate a signed upload URL (enforces acting-for family permission + vault_keep consent)
router.post(
  '/records/upload-url',
  protect,
  authorizeRoles('Patient'),
  actingFor,
  requirePermission('manageProfile'),
  createUploadUrl
);

export default router;
