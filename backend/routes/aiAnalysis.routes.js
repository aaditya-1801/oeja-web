import express from 'express';
import multer from 'multer';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import {
  analyzeFile,
  getMyAnalyses,
  getAnalysisById,
} from '../controllers/aiAnalysis.controller.js';

const router = express.Router();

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

// POST /api/ai-analysis/analyze — upload & analyse a medical file
router.post(
  '/analyze',
  protect,
  authorizeRoles('Patient'),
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
