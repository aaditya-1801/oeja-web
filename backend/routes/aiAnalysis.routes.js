import express from 'express';
import multer from 'multer';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import { actingFor, requirePermission } from '../middleware/family.middleware.js';
import { consent } from '../services/consent.service.js';
import {
  analyzeFile,
  getMyAnalyses,
  getAnalysisById,
} from '../controllers/aiAnalysis.controller.js';

const router = express.Router();

// Feature flag guard for legacy AI services
router.use((req, res, next) => {
  if (process.env.ENABLE_LEGACY_AI !== 'true') {
    return res.status(403).json({
      message: 'Legacy AI service (Skin AI) is disabled. Please use OejaScan at /scan.',
      code: 'LEGACY_AI_DISABLED',
    });
  }
  next();
});

// Use memory storage so we get req.file.buffer (needed to forward to FastAPI)
const memoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB max
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'application/pdf'];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only PDF, JPG, and PNG files are allowed.'), false);
    }
  },
});

/**
 * Enforce active `scan_review` consent BEFORE Multer buffers the uploaded file
 * into memory, preventing unconsented 10 MB uploads from consuming server RAM.
 */
export const requireScanConsent = async (req, res, next) => {
  try {
    if (!req.patient) {
      return res.status(404).json({ message: 'Patient profile not found.' });
    }
    await consent.require(req.patient._id, 'scan_review');
    return next();
  } catch (err) {
    return next(err);
  }
};

// POST /api/ai-analysis/analyze — upload & analyse a medical file
router.post(
  '/analyze',
  protect,
  authorizeRoles('Patient'),
  actingFor,
  requirePermission('manageProfile'),
  requireScanConsent,
  (req, res, next) => {
    memoryUpload.single('file')(req, res, (err) => {
      if (err) {
        return res.status(400).json({ message: err.message });
      }
      next();
    });
  },
  analyzeFile
);

// GET /api/ai-analysis/my-analyses — list all analyses for the patient
router.get('/my-analyses', protect, authorizeRoles('Patient'), getMyAnalyses);

// GET /api/ai-analysis/:id — get a single analysis
router.get('/:id', protect, authorizeRoles('Patient'), getAnalysisById);

export default router;
