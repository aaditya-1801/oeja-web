import express from 'express';
import authRoutes from './auth.routes.js';
import patientRoutes from './patient.routes.js';
import doctorRoutes from './doctor.routes.js';
import appointmentRoutes from './appointment.routes.js';
import adminRoutes from './admin.routes.js';
import analyticsRoutes from './analytics.routes.js';
import medicalRecordRoutes from './medicalRecord.routes.js';
import reviewRoutes from './review.routes.js';
import uploadRoutes from './upload.routes.js';
import paymentRoutes from './payment.routes.js';
import notificationRoutes from './notification.route.js';
import askDocRoutes from './askdoc.routes.js';
import helperRoutes from './helper.routes.js';
import hospitalRoutes from './hospital.routes.js';
import rekhaRoutes from './rekha.routes.js';
import shareRoutes from './share.routes.js';

// OejaScan Platform Routes
import scanRoutes from './scan.routes.js';
import radiologyRoutes from './radiology.routes.js';
import adminOejaScanRoutes from './adminOejaScan.routes.js';
import aiCallbackRoutes from './aiCallback.routes.js';

// OejaVault & ABHA/ABDM Routes
import vaultRoutes from './vault.routes.js';
import abhaRoutes from './abha.routes.js';
import abdmRoutes from './abdm.routes.js';
import prescriptionRoutes from './prescription.routes.js';

const router = express.Router();

/**
 * MASTER ROUTE MOUNTING (prefixed with /api in server.js)
 *
 * Active core services:
 *   1. OejaScan (patient imaging intake, radiology desk, researcher datasets, admin QA)
 *   2. OejaRekha (hospital companion bookings, helper portal, ops desk)
 *   3. OejaVault (health records cabinet, ABHA/ABDM sync, OTP sharing)
 *   4. Doctor Consultation (appointments, doctor portal, prescriptions)
 *   5. AskDoc (instant doctor consultation flow)
 *
 * Temporarily unhooked services (source files retained on disk for future rollout):
 *   - Partner portal (/partner)
 *   - Volunteer network (/volunteers)
 *   - Emergency SOS dispatch (/emergencies)
 *   - Health Chat Bot (/chat)
 *   - Standalone AI Report Analysis (/ai-analysis)
 *   - Standalone Lab Reports (/lab-reports)
 */

// 1. OejaScan Platform Routes
router.use('/scan', scanRoutes);
router.use('/radiology', radiologyRoutes);
router.use('/admin', adminOejaScanRoutes);
router.use('/ai', aiCallbackRoutes);
router.use('/mock-ai', aiCallbackRoutes);

// 2. Core Identity & Doctor Consultation Routes
router.use('/auth', authRoutes);
router.use('/patients', patientRoutes);
router.use('/doctors', doctorRoutes);
router.use('/appointments', appointmentRoutes);
router.use('/reviews', reviewRoutes);

// 3. OejaVault, Medical Records & ABHA/ABDM Routes
router.use('/medical-records', medicalRecordRoutes);
router.use('/vault', vaultRoutes);
router.use('/abdm', abdmRoutes);
router.use('/prescriptions', prescriptionRoutes);
router.use('/share', shareRoutes);
router.use('/abha', abhaRoutes);

// 4. AskDoc Instant Consultation Routes
router.use('/askdoc', askDocRoutes);

// 5. OejaRekha Hospital Companion Routes
router.use('/rekha/helpers', helperRoutes);
router.use('/hospitals', hospitalRoutes);
router.use('/rekha', rekhaRoutes);

// 6. Platform Core Operations & Utilities
router.use('/admin', adminRoutes);
router.use('/analytics', analyticsRoutes);
router.use('/payments', paymentRoutes);
router.use('/upload', uploadRoutes);
router.use('/notifications', notificationRoutes);

export default router;
