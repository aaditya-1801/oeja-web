import express from 'express';
import multer from 'multer';
import { protect } from '../middleware/auth.middleware.js';
import {
  createCase,
  uploadCaseFiles,
  markUploadComplete,
  getMyCases,
  getCaseById,
  acceptQuote,
  verifyPayment,
  saveUnroutableToVault,
  getCaseReport,
  downloadCaseReportPdf,
  streamSignedFile,
} from '../controllers/scan.controller.js';

const router = express.Router();

// Memory upload for intake (up to 50MB per file)
const memoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
});

// Storage streaming signed URL route (publicly accessible via signed token verification)
router.get('/storage/file/:token', streamSignedFile);

// Patient Scan Routes
router.post('/cases', protect, createCase);
router.post('/cases/:id/upload', protect, memoryUpload.array('files', 15), uploadCaseFiles);
router.post('/cases/:id/upload-complete', protect, markUploadComplete);
router.get('/cases', protect, getMyCases);
router.get('/cases/:id', protect, getCaseById);
router.post('/cases/:id/accept-quote', protect, acceptQuote);
router.post('/cases/:id/verify-payment', protect, verifyPayment);
router.post('/cases/:id/save-to-vault', protect, saveUnroutableToVault);
router.get('/cases/:id/report', protect, getCaseReport);
router.get('/cases/:id/report/download', protect, downloadCaseReportPdf);

export default router;
