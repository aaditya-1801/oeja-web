import express from 'express';
import multer from 'multer';
import { protect } from '../middleware/auth.middleware.js';
import {
  getIntakeBootstrap,
  createCase,
  authorizePaymentHold,
  scanCheckout,
  uploadCaseFiles,
  submitCentreLink,
  submitCaseConsents,
  resolveIdentityMismatch,
  markUploadComplete,
  getMyCases,
  getCaseById,
  acceptQuote,
  verifyPayment,
  saveUnroutableToVault,
  getCaseReport,
  downloadCaseReportPdf,
  getMyConsents,
  withdrawMyResearchConsent,
  revokeCaseAbhaLink,
  respondAbhaDoctorApproval,
  createPatientComplaint,
  getMyComplaints,
  streamSignedFile,
} from '../controllers/scan.controller.js';

const router = express.Router();

// Memory upload for intake (up to 100MB per file, up to 30 files per batch / CD folder)
const memoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 100 * 1024 * 1024 },
});

// Storage streaming signed URL route (10-minute RBAC-verified token)
router.get('/storage/file/:token', streamSignedFile);

// Bootstrap config, bilingual consent policies, and bookable linked family members
router.get('/bootstrap', protect, getIntakeBootstrap);

// Patient & Linked Family Scan Case Routes (Steps 1-4, 10, 11)
router.post('/cases', protect, createCase);
router.get('/cases/:id/payment-hold', protect, authorizePaymentHold);
router.post('/cases/:id/payment-hold', protect, authorizePaymentHold);
router.get('/checkout/:id/:expires/:token', scanCheckout);
router.post('/checkout/:id/:expires/:token', scanCheckout);
router.post('/cases/:id/upload', protect, memoryUpload.array('files', 30), uploadCaseFiles);
router.post('/cases/:id/centre-link', protect, submitCentreLink);
router.post('/cases/:id/consents', protect, submitCaseConsents);
router.post('/cases/:id/identity-confirm', protect, resolveIdentityMismatch);
router.post('/cases/:id/upload-complete', protect, markUploadComplete);
router.get('/cases', protect, getMyCases);
router.get('/cases/:id', protect, getCaseById);
router.get('/cases/:id/report', protect, getCaseReport);
router.get('/cases/:id/report/download', protect, downloadCaseReportPdf);

// DPDP Consent Settings & Research Withdrawal + ABHA Controls (Step 3 & Step 10)
router.get('/consents/my', protect, getMyConsents);
router.post('/consents/research/withdraw', protect, withdrawMyResearchConsent);
router.post('/cases/:id/abha/revoke', protect, revokeCaseAbhaLink);
router.post('/cases/:id/abha/doctor-approval', protect, respondAbhaDoctorApproval);

// Patient Complaints (Step 11)
router.post('/complaints', protect, createPatientComplaint);
router.get('/complaints', protect, getMyComplaints);

// Legacy quote/payment/vault compatibility routes
router.post('/cases/:id/accept-quote', protect, acceptQuote);
router.post('/cases/:id/verify-payment', protect, verifyPayment);
router.post('/cases/:id/save-to-vault', protect, saveUnroutableToVault);

export default router;
