
import express from 'express';

import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';

import {
  createUploadUrl,
  createRecord,
  getPatientRecords,
  downloadRecord,
  deleteRecord,
} from '../controllers/vault.controller.js';

const router = express.Router();

// Generate a signed upload URL
router.post(
  '/records/upload-url',
  protect,
  authorizeRoles('Patient'),
  createUploadUrl
);

router.post(
  '/records',
  protect,
  authorizeRoles('Patient'),
  createRecord
);

// Get logged-in patient's Vault records
router.get(
  '/records',
  protect,
  authorizeRoles('Patient'),
  getPatientRecords
);

// Generate a temporary download URL
router.get(
  '/records/:id/download',
  protect,
  authorizeRoles('Patient'),
  downloadRecord
);

router.delete(
  '/records/:id',
  protect,
  authorizeRoles('Patient'),
  deleteRecord
);

export default router;
