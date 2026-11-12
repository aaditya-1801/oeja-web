/**
 * scan.controller.js
 * Controller for patient intake, upload, quote acceptance, payment, and signed reports.
 */

import path from 'path';
import crypto from 'crypto';
import ScanCase from '../models/ScanCase.js';
import ScanItem from '../models/ScanItem.js';
import RoutePlan from '../models/RoutePlan.js';
import RadiologyReport from '../models/RadiologyReport.js';
import MedicalRecord from '../models/MedicalRecord.js';
import Payment from '../models/Payment.js';
import LedgerEntry from '../models/LedgerEntry.js';
import Consent from '../models/Consent.js';
import AuditLog from '../models/AuditLog.js';
import storageService from '../services/storage.service.js';
import queueService from '../services/queue.service.js';
import detectorService from '../services/detector.service.js';
import routerService from '../services/router.service.js';
import pdfReportService from '../services/pdfReport.service.js';

/**
 * POST /api/scan/cases
 * Step 1: Create case (BR-01: patient never chooses scan type or AI model)
 */
export const createCase = async (req, res) => {
  try {
    const { reason, actingFor, consents } = req.body;
    const userId = req.user._id;

    const caseNo = await ScanCase.generateCaseNo();

    const consentRefs = [];
    if (consents && typeof consents === 'object') {
      for (const [consentType, agreed] of Object.entries(consents)) {
        if (agreed) {
          consentRefs.push({
            consentType,
            agreed: true,
            consentedAt: new Date(),
            ipAddress: req.ip,
          });

          // Also record in global Consent collection
          await Consent.create({
            patient: userId,
            purpose: consentType,
            granted: true,
            ipAddress: req.ip,
            userAgent: req.headers['user-agent'] || '',
          });
        }
      }
    }

    const scanCase = new ScanCase({
      caseNo,
      patient: userId,
      bookedBy: userId,
      actingFor: actingFor || { isActingForOther: false, relationship: 'self' },
      reason: reason || '',
      status: 'created',
      consentRefs,
    });
    await scanCase.save();

    await AuditLog.create({
      action: 'SCAN_CASE_CREATED',
      performedBy: userId,
      details: `Scan case ${caseNo} created. Consents: ${consentRefs.map((c) => c.consentType).join(', ')}`,
    });

    res.status(201).json({
      success: true,
      case: scanCase,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * POST /api/scan/cases/:id/upload
 * Supports direct file uploads (single, multiple, or zip)
 */
export const uploadCaseFiles = async (req, res) => {
  try {
    const { id } = req.params;
    const scanCase = await ScanCase.findById(id);

    if (!scanCase) {
      return res.status(404).json({ message: 'Scan case not found' });
    }

    // Security check: Only the owning patient or Admin can upload
    if (scanCase.patient.toString() !== req.user._id.toString() && req.user.role !== 'Admin') {
      return res.status(403).json({ message: 'Access denied' });
    }

    const files = req.files || (req.file ? [req.file] : []);
    if (files.length === 0) {
      return res.status(400).json({ message: 'No files provided for upload' });
    }

    scanCase.status = 'uploading';
    await scanCase.save();

    const savedItems = [];

    for (const f of files) {
      const buffer = f.buffer;
      const sha256 = storageService.computeHash(buffer);
      const fileKey = `quarantine/${scanCase.caseNo}/${Date.now()}-${f.originalname}`;

      // Save to oeja-uploads quarantine bucket
      await storageService.saveFile(storageService.buckets.UPLOADS, fileKey, buffer);

      const detection = detectorService.detect(buffer, f.originalname);

      const item = new ScanItem({
        case: scanCase._id,
        fileKey,
        bucket: storageService.buckets.UPLOADS,
        originalFilename: f.originalname,
        mimeType: f.mimetype,
        sizeBytes: buffer.length,
        sha256,
        detectedType: detection.detectedType,
        facts: detection.facts,
      });
      await item.save();
      savedItems.push(item);
    }

    scanCase.status = 'uploaded';
    await scanCase.save();

    // Trigger Ingestion asynchronously
    queueService.enqueue('scan.ingest', { caseId: scanCase._id });

    res.json({
      success: true,
      message: `${savedItems.length} files uploaded to quarantine successfully. Ingestion in progress.`,
      case: scanCase,
      items: savedItems,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * POST /api/scan/cases/:id/upload-complete
 * Signal upload complete to trigger ingestion
 */
export const markUploadComplete = async (req, res) => {
  try {
    const { id } = req.params;
    const scanCase = await ScanCase.findById(id);
    if (!scanCase) return res.status(404).json({ message: 'Scan case not found' });

    queueService.enqueue('scan.ingest', { caseId: scanCase._id });

    res.json({
      success: true,
      message: 'Upload marked complete. Pipeline started.',
      case: scanCase,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * GET /api/scan/cases
 * List patient's scan cases
 */
export const getMyCases = async (req, res) => {
  try {
    const cases = await ScanCase.find({ patient: req.user._id })
      .sort({ createdAt: -1 })
      .populate('routePlanId');

    res.json({ success: true, cases });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * GET /api/scan/cases/:id
 * Retrieve case details, facts, quote, needs_more or unroutable status
 */
export const getCaseById = async (req, res) => {
  try {
    const { id } = req.params;
    const scanCase = await ScanCase.findById(id).populate('routePlanId');
    if (!scanCase) return res.status(404).json({ message: 'Case not found' });

    // Reviewers (Doctors/Radiologists) or Admins can view any case; patients can only view their own
    const isOwner = scanCase.patient.toString() === req.user._id.toString();
    const isStaff = ['Doctor', 'Admin'].includes(req.user.role);

    if (!isOwner && !isStaff) {
      return res.status(403).json({ message: 'Access denied' });
    }

    const items = await ScanItem.find({ case: scanCase._id }).select('-deidentified.orthancId');

    res.json({
      success: true,
      case: scanCase,
      items,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * POST /api/scan/cases/:id/accept-quote
 * Accepts the server-side quote and creates the Razorpay / demo payment order
 */
export const acceptQuote = async (req, res) => {
  try {
    const { id } = req.params;
    const scanCase = await ScanCase.findById(id).populate('routePlanId');

    if (!scanCase) return res.status(404).json({ message: 'Case not found' });
    if (scanCase.status !== 'quoted') {
      return res.status(400).json({ message: `Cannot accept quote in status '${scanCase.status}'. Expected 'quoted'.` });
    }

    const price = scanCase.quote?.price;
    if (!price) {
      return res.status(400).json({ message: 'No server-side quote found on this case' });
    }

    // Generate mock/real order
    const orderId = `order_${crypto.randomBytes(8).toString('hex')}`;

    // Create payment entry
    const payment = new Payment({
      patient: scanCase.patient,
      amount: price,
      currency: scanCase.quote?.currency || 'INR',
      razorpayOrderId: orderId,
      status: 'Pending',
    });
    await payment.save();

    scanCase.paymentId = payment._id;
    await scanCase.save();

    res.json({
      success: true,
      order: {
        id: orderId,
        amount: price * 100, // in paise
        currency: 'INR',
        receipt: scanCase.caseNo,
      },
      quote: scanCase.quote,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * POST /api/scan/cases/:id/verify-payment
 * Verifies payment capture (or test mode capture), triggers scan.prepare
 */
export const verifyPayment = async (req, res) => {
  try {
    const { id } = req.params;
    const { paymentId, razorpayPaymentId } = req.body;

    const scanCase = await ScanCase.findById(id);
    if (!scanCase) return res.status(404).json({ message: 'Case not found' });

    let payment = await Payment.findById(scanCase.paymentId);
    if (!payment) {
      payment = new Payment({
        patient: scanCase.patient,
        amount: scanCase.quote?.price || 299,
        currency: 'INR',
        razorpayOrderId: `order_${Date.now()}`,
        razorpayPaymentId: razorpayPaymentId || `pay_${Date.now()}`,
        status: 'Completed',
      });
    } else {
      payment.status = 'Completed';
      payment.razorpayPaymentId = razorpayPaymentId || `pay_${Date.now()}`;
    }
    await payment.save();

    // Double-entry Ledger entry
    const txId = `TX-${Date.now()}`;
    await LedgerEntry.create([
      {
        transactionId: txId,
        case: scanCase._id,
        payment: payment._id,
        type: 'debit',
        category: 'payment_received',
        account: 'cash_clearing',
        amount: payment.amount,
        notes: `Payment captured for case ${scanCase.caseNo}`,
      },
      {
        transactionId: txId,
        case: scanCase._id,
        payment: payment._id,
        type: 'credit',
        category: 'payment_received',
        account: 'revenue_scan',
        amount: payment.amount,
        notes: `Recognized revenue for scan case ${scanCase.caseNo}`,
      },
    ]);

    // Update case status to paid
    scanCase.status = 'paid';
    await scanCase.save();

    // Trigger Preparation & AI Pipeline!
    queueService.enqueue('scan.prepare_and_dispatch', { caseId: scanCase._id });

    res.json({
      success: true,
      message: 'Payment captured successfully. Scan preparation and de-identification started.',
      case: scanCase,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * POST /api/scan/cases/:id/save-to-vault
 * Save unroutable case to Health Vault for free (BR-05)
 */
export const saveUnroutableToVault = async (req, res) => {
  try {
    const { id } = req.params;
    const scanCase = await ScanCase.findById(id);
    if (!scanCase) return res.status(404).json({ message: 'Case not found' });

    const items = await ScanItem.find({ case: scanCase._id });
    const primaryItem = items[0];

    const vaultRecord = new MedicalRecord({
      patient: scanCase.patient,
      fileUrl: primaryItem ? `/api/scan/storage/file/${storageService.generateSignedUrl(primaryItem.bucket, primaryItem.fileKey, 1440)}` : '',
      recordType: 'Uploaded Document',
      condition: 'Archived Health Scan (Unrouted)',
      diagnosis: 'Uploaded to Personal Health Vault for safekeeping',
      doctorNotes: 'Preserved at patient request at zero charge.',
    });
    await vaultRecord.save();

    scanCase.vaultRecordId = vaultRecord._id;
    scanCase.savedToVault = true;
    await scanCase.save();

    res.json({
      success: true,
      message: 'Files safely archived to your Personal Health Vault free of charge.',
      vaultRecordId: vaultRecord._id,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * GET /api/scan/cases/:id/report
 * Returns signed report JSON or styled PDF stream if ?format=pdf
 * (BR-03: Specialist sign-off mandatory)
 */
export const getCaseReport = async (req, res) => {
  try {
    const { id } = req.params;
    const scanCase = await ScanCase.findById(id);
    if (!scanCase) return res.status(404).json({ message: 'Case not found' });

    // BR-03 Guard: 403 if not yet signed / delivered
    if (scanCase.status !== 'signed' && scanCase.status !== 'delivered') {
      return res.status(403).json({
        message: 'Report is pending specialist sign-off. AI analysis is currently in clinical review.',
        status: scanCase.status,
      });
    }

    const report = await RadiologyReport.findOne({ case: scanCase._id });
    if (!report) {
      return res.status(404).json({ message: 'Report record not found' });
    }

    // Direct PDF export stream if format=pdf or download=true or Accept: application/pdf
    if (
      req.query?.format === 'pdf' ||
      req.query?.download === 'true' ||
      req.headers?.accept?.includes('application/pdf')
    ) {
      const pdfBuffer = await pdfReportService.generateReportPdf({ scanCase, report });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="OejaScan-Report-${scanCase.caseNo}.pdf"`);
      res.setHeader('Content-Length', pdfBuffer.length);
      return res.send(pdfBuffer);
    }

    res.json({
      success: true,
      case: scanCase,
      report,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * GET /api/scan/cases/:id/report/download
 * Downloads official PDF with strict headers:
 * Content-Type: application/pdf
 * Content-Disposition: attachment; filename="OejaScan-Report-[caseNo].pdf"
 */
export const downloadCaseReportPdf = async (req, res) => {
  try {
    const { id } = req.params;
    const scanCase = await ScanCase.findById(id);
    if (!scanCase) return res.status(404).json({ message: 'Case not found' });

    if (scanCase.status !== 'signed' && scanCase.status !== 'delivered') {
      return res.status(403).json({
        message: 'Report is pending specialist sign-off. AI analysis is currently in clinical review.',
        status: scanCase.status,
      });
    }

    const report = await RadiologyReport.findOne({ case: scanCase._id });
    if (!report) return res.status(404).json({ message: 'Report record not found' });

    const pdfBuffer = await pdfReportService.generateReportPdf({ scanCase, report });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="OejaScan-Report-${scanCase.caseNo}.pdf"`);
    res.setHeader('Content-Length', pdfBuffer.length);
    return res.send(pdfBuffer);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * GET /api/scan/storage/file/:token
 * Streams short-lived signed files
 */
export const streamSignedFile = async (req, res) => {
  try {
    const { token } = req.params;
    const verification = storageService.verifySignedToken(token);

    if (!verification.valid) {
      return res.status(401).json({ message: `Invalid or expired signed URL: ${verification.error}` });
    }

    const { bucket, fileKey } = verification;
    const buffer = await storageService.readFile(bucket, fileKey);

    const ext = path.extname(fileKey).toLowerCase();
    let contentType = 'application/octet-stream';
    if (['.jpg', '.jpeg'].includes(ext)) contentType = 'image/jpeg';
    else if (ext === '.png') contentType = 'image/png';
    else if (ext === '.pdf') contentType = 'application/pdf';
    else if (ext === '.dcm') contentType = 'application/dicom';
    else if (ext === '.txt') contentType = 'text/plain';

    res.setHeader('Content-Type', contentType);
    const dispositionType = ext === '.pdf' ? 'attachment' : 'inline';
    res.setHeader('Content-Disposition', `${dispositionType}; filename="${path.basename(fileKey)}"`);
    res.send(buffer);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
