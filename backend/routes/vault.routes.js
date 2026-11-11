
import express from 'express';

import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import { createUploadUrl } from '../controllers/vault.controller.js';

const router = express.Router();

// Generate a signed upload URL
router.post(
  '/records/upload-url',
  protect,
  authorizeRoles('Patient'),
  createUploadUrl
);

export default router;
