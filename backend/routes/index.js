import express from 'express';
import authRoutes from './auth.routes.js';
import patientRoutes from './patient.routes.js';
import doctorRoutes from './doctor.routes.js'; 
import appointmentRoutes from './appointment.routes.js';
import adminRoutes from './admin.routes.js'; // <--- Already here!
import analyticsRoutes from './analytics.routes.js';
import medicalRecordRoutes from './medicalRecord.routes.js';
import labReportRoutes from './labReport.routes.js';
import partnerRoutes from './partner.routes.js';
import reviewRoutes from './review.routes.js';
import uploadRoutes from './upload.routes.js';
import paymentRoutes from './payment.routes.js';
import notificationRoutes from './notification.route.js';
import askDocRoutes from './askdoc.routes.js';
import chatRoutes from './chat.routes.js';
import emergencyRoutes from './emergency.routes.js';
import volunteerRoutes from './volunteer.routes.js';
import aiAnalysisRoutes from './aiAnalysis.routes.js';
import familyRoutes from './family.routes.js';
import consentRoutes from './consent.routes.js';
import helperRoutes from './helper.routes.js';
import hospitalRoutes from './hospital.routes.js';
import rekhaRoutes from './rekha.routes.js';
import shareRoutes from './share.routes.js';

// OejaScan Platform Routes
import scanRoutes from './scan.routes.js';
import radiologyRoutes from './radiology.routes.js';
import adminOejaScanRoutes from './adminOejaScan.routes.js';
import aiCallbackRoutes from './aiCallback.routes.js';
import vaultRoutes from './vault.routes.js';

const router = express.Router();

/**
 * MASTER ROUTE MOUNTING
 * All these routes will be prefixed with /api in server.js
 */

// OejaScan Platform Routes
router.use('/scan', scanRoutes);
router.use('/radiology', radiologyRoutes);
router.use('/admin', adminOejaScanRoutes);
router.use('/ai', aiCallbackRoutes);
router.use('/mock-ai', aiCallbackRoutes);

// Core Identity & Profile Routes
router.use('/auth', authRoutes);
router.use('/patients', patientRoutes);
router.use('/doctors', doctorRoutes);

// Managed family profiles, linked adults and profile claiming (Phase 5 + 6)
router.use('/family', familyRoutes);

// Versioned bilingual legal consent & withdrawal (Phase 7 + 8)
router.use('/consents', consentRoutes);

// Clinical & Operational Routes
router.use('/appointments', appointmentRoutes);
router.use('/medical-records', medicalRecordRoutes);

router.use('/vault', vaultRoutes);
//4: public, OTP-protected Vault sharing
router.use('/share', shareRoutes);

router.use('/lab-reports', labReportRoutes);
router.use('/reviews', reviewRoutes);
// Business & Platform Routes
router.use('/admin', adminRoutes); // <--- Perfectly mounted here!
router.use('/analytics', analyticsRoutes);
router.use('/partner', partnerRoutes);
router.use('/payments', paymentRoutes);
router.use('/askdoc', askDocRoutes);
router.use('/chat', chatRoutes);
router.use('/emergencies', emergencyRoutes);
router.use('/volunteers', volunteerRoutes);
router.use('/rekha/helpers', helperRoutes);
router.use('/hospitals', hospitalRoutes);
router.use('/rekha', rekhaRoutes);
// AI Medical Analysis
router.use('/ai-analysis', aiAnalysisRoutes);
// Utility & System Routes
router.use('/upload', uploadRoutes);
router.use('/notifications', notificationRoutes);

export default router;
