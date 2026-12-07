/**
 * delivery.service.js
 * Step 10: Return signed report to Patient, Permitted Family & Oeja Vault.
 * - Re-hydrates patient name from Clinical system (Identity Vault / User) into final PDF.
 * - Saves PDF in Clinical bucket + creates proper MedicalRecord (Patient._id, source: 'scan').
 * - Sends zero-medical-detail notification ("Your report is ready").
 * - Captures Razorpay payment hold & posts double-entry ledger.
 * - Links FHIR R4 DiagnosticReport to ABHA (ABDM M2) if consented.
 * - Schedules Copy 2 deletion at signedAt + 90 days & sets two-layer retention timers.
 */

import storageService from './storage.service.js';
import pdfReportService from './pdfReport.service.js';
import { linkSignedReportToAbhaM2 } from './scanAbha.service.js';
import { getActiveScanConfig } from './scanConfig.service.js';
import { recordScanAuditEvent } from './scanAudit.service.js';
import { ingestBufferToVault } from './vaultIngest.service.js';
import ScanCase from '../models/ScanCase.js';
import ScanItem from '../models/ScanItem.js';
import ScanIdentityVault from '../models/ScanIdentityVault.js';
import RadiologyReport from '../models/RadiologyReport.js';
import MedicalRecord from '../models/MedicalRecord.js';
import Patient from '../models/Patient.js';
import User from '../models/User.js';
import Payment from '../models/Payment.js';
import LedgerEntry from '../models/LedgerEntry.js';
import Notification from '../models/Notification.js';
import { captureScanPayment } from './scanPayment.service.js';

export class DeliveryService {
  static async deliverCase(caseId) {
    const scanCase = await ScanCase.findById(caseId);
    if (!scanCase) throw new Error(`ScanCase ${caseId} not found`);

    const report = await RadiologyReport.findOne({ case: scanCase._id, status: 'signed' });
    if (!report) throw new Error(`No signed RadiologyReport found for case ${caseId}`);

    // If Major Difference requires Clinical Lead review, block final delivery until Lead approves
    if (
      scanCase.clinicalLeadReview?.required &&
      !['approved', 'amended'].includes(scanCase.clinicalLeadReview?.status)
    ) {
      scanCase.status = 'clinical_lead_review';
      await scanCase.save();
      return {
        success: false,
        pendingClinicalLead: true,
        case: scanCase,
        report,
      };
    }

    const config = await getActiveScanConfig();

    // 1. Re-hydrate patient identity from Clinical system (NEVER shown to radiologist!)
    const vaultEntry = await ScanIdentityVault.findOne({ case: scanCase._id });
    const patientUser = await User.findById(scanCase.patient);
    const patientDisplayName =
      vaultEntry?.clinicalIdentitySnapshot?.fullName ||
      (scanCase.actingFor?.isActingForOther
        ? scanCase.actingFor.patientName
        : `${patientUser?.firstName || ''} ${patientUser?.lastName || ''}`.trim()) ||
      'Oeja Patient';

    // 2. Bilingual simple-language patient summary
    const isUrgent = Boolean(report.isUrgent || scanCase.urgent);
    const isMajorDiff = report.centreComparison?.category === 'major_difference';

    const summaryEnglish =
      report.summaryEnglish ||
      `Specialist Second Opinion: ${report.impression}. Recommended Next Step: ${report.recommendations || 'Discuss this report with your treating doctor.'}${
        isMajorDiff
          ? ' [IMPORTANT: A major difference from your centre report was reviewed by our Clinical Lead — please use the Talk to a Doctor button.]'
          : ''
      }${isUrgent ? ' [URGENT: Please seek prompt medical care or call 108 if symptoms worsen.]' : ''}`;

    const summaryHindi =
      report.summaryHindi ||
      `विशेषज्ञ सेकंड ओपिनियन: ${report.impression}। सलाह: ${report.recommendations || 'कृपया इस रिपोर्ट के साथ अपने चिकित्सक से परामर्श करें।'}${
        isMajorDiff
          ? ' [महत्वपूर्ण: सेंटर रिपोर्ट से बड़ा अंतर पाया गया है जिसकी क्लिनिकल लीड द्वारा समीक्षा हो चुकी है — कृपया डॉक्टर से बात करें।]'
          : ''
      }${isUrgent ? ' [अत्यावश्यक: कृपया तुरंत चिकित्सा सहायता लें या गंभीर लक्षणों में 108 पर कॉल करें।]' : ''}`;

    report.summaryEnglish = summaryEnglish;
    report.summaryHindi = summaryHindi;

    // 3. Generate Official Signed PDF with re-hydrated clinical name + credentials + disclaimer
    let reportPdfContent;
    try {
      reportPdfContent = await pdfReportService.generateReportPdf({
        scanCase,
        report,
        patientIdentity: {
          fullName: patientDisplayName,
          ageYears: vaultEntry?.clinicalIdentitySnapshot?.ageYears,
          sex: vaultEntry?.clinicalIdentitySnapshot?.sex,
        },
      });
    } catch (pdfErr) {
      console.warn('PDFKit generation fallback:', pdfErr.message);
      reportPdfContent = Buffer.from(
        `%PDF-1.4\nOEJASWASTHSETU MEDICAL RADIOLOGY REPORT\nCase Number: ${scanCase.caseNo}\nPatient: ${patientDisplayName}\n`
      );
    }

    const pdfKey = `reports/${scanCase.caseNo}/OejaScan-Report-${scanCase.caseNo}.pdf`;
    await storageService.saveFile(storageService.buckets.CLINICAL, pdfKey, reportPdfContent);
    report.pdfStorageKey = pdfKey;
    report.pdfUrl = storageService.generateSignedUrl(
      storageService.buckets.CLINICAL,
      pdfKey,
      Math.ceil((config.signedUrlTtlSeconds || 600) / 60),
      'patient',
      { caseId: scanCase._id }
    );
    await report.save();

    // 4. Link into Patient's Oeja Vault (fixing MedicalRecord.patient -> Patient._id!)
    let patientDoc = await Patient.findOne({ user: scanCase.patient });
    if (!patientDoc && patientUser) {
      try {
        patientDoc = await Patient.create({ user: scanCase.patient });
      } catch {
        patientDoc = null;
      }
    }

    let vaultRecord = null;
    if (patientDoc) {
      try {
        const ingested = await ingestBufferToVault({
          patientId: patientDoc._id,
          buffer: reportPdfContent,
          mimeType: 'application/pdf',
          type: 'Report',
          source: 'scan',
          title: `OejaScan Second-Opinion Report (${scanCase.caseNo})`,
          diagnosis: report.impression || '',
          notes: summaryEnglish,
          hiTypeOverride: 'DiagnosticReport',
          uploadedBy: scanCase.patient,
          metadata: {
            caseNo: scanCase.caseNo,
            oejaCode: scanCase.oejaCode,
            comparisonCategory: report.centreComparison?.category || '',
            reviewerName: report.reviewerName,
          },
          extractedValues: {
            caseNo: scanCase.caseNo,
            oejaCode: scanCase.oejaCode,
            comparisonCategory: report.centreComparison?.category || '',
          },
          skipMagicCheck: true,
        });
        vaultRecord = ingested.record;
      } catch (vaultErr) {
        console.warn('Unified Vault ingest fallback for OejaScan:', vaultErr.message);
      }
    }

    if (!vaultRecord) {
      vaultRecord = new MedicalRecord({
        patient: patientDoc ? patientDoc._id : scanCase.patient,
        fileUrl: report.pdfUrl,
        fileKey: pdfKey,
        type: 'Report',
        source: 'scan',
        recordType: 'Uploaded Document',
        title: `OejaScan Second-Opinion Report (${scanCase.caseNo})`,
        condition: (report.impression || 'OejaScan Second-Opinion Report').substring(0, 80),
        diagnosis: report.impression,
        doctorNotes: `Signed Second-Opinion Report by ${report.reviewerName} (${report.reviewerQualification || 'Radiologist'}, Reg: ${report.reviewerRegistrationNumber})`,
        notes: summaryEnglish,
        extractedValues: {
          caseNo: scanCase.caseNo,
          oejaCode: scanCase.oejaCode,
          comparisonCategory: report.centreComparison?.category || '',
        },
      });
      await vaultRecord.save();
    }

    scanCase.vaultRecordId = vaultRecord._id;
    scanCase.savedToVault = true;

    // 5. Capture Razorpay Payment Hold if authorized
    let captureVerified = false;
    if (scanCase.paymentHold?.status === 'authorized_hold' && scanCase.paymentHold.provider === 'razorpay') {
      try { captureVerified = await captureScanPayment(scanCase); }
      catch {
        await recordScanAuditEvent({
          action: 'VERIFIED_SCAN_CAPTURE_PENDING', caseId: scanCase._id, caseNo: scanCase.caseNo,
          actorUser: report.reviewer, actorRole: 'system', copyType: 'none', reason: 'Provider capture requires reconciliation.',
        });
      }
    }
    if (captureVerified) {
      const amount = scanCase.paymentHold.amountInr || scanCase.quote?.price || 299;
      let payment = scanCase.paymentId ? await Payment.findById(scanCase.paymentId) : null;
      if (!payment) {
        payment = new Payment({
          patient: scanCase.patient,
          amount,
          currency: 'INR',
          razorpayOrderId: scanCase.paymentHold.razorpayOrderId || `order_${Date.now()}`,
          razorpayPaymentId: scanCase.paymentHold.razorpayPaymentId || `pay_${Date.now()}`,
          status: 'Completed',
        });
      } else {
        payment.status = 'Completed';
      }
      await payment.save();
      scanCase.paymentId = payment._id;
      scanCase.paymentHold.status = 'captured';
      scanCase.paymentHold.capturedAt = new Date();

      const txId = `TX-CAP-${Date.now()}`;
      await LedgerEntry.create([
        {
          transactionId: txId,
          case: scanCase._id,
          payment: payment._id,
          type: 'debit',
          category: 'payment_received',
          account: 'cash_clearing',
          amount,
          notes: `Payment hold captured on delivery for case ${scanCase.caseNo}`,
        },
        {
          transactionId: txId,
          case: scanCase._id,
          payment: payment._id,
          type: 'credit',
          category: 'payment_received',
          account: 'revenue_scan',
          amount,
          notes: `Recognized second-opinion revenue for case ${scanCase.caseNo}`,
        },
      ]);
    }

    // 6. Schedule Two-Layer Retention & 90-Day Radiologist Copy Deletion (Slide 34)
    const now = new Date();
    const retentionDays = config.retentionDays || {};
    const radDeleteAt = new Date(
      (report.signedAt || now).getTime() + (retentionDays.radiologistCopyAfterSignOff || 90) * 86400000
    );
    const hotUntil = new Date(now.getTime() + (retentionDays.hotWorkingCopy || 30) * 86400000);
    const legalArchiveUntil = new Date(
      now.getTime() + (retentionDays.legalRecordArchive || 1095) * 86400000
    );

    scanCase.copies = {
      ...(scanCase.copies || {}),
      radiologistCopyDeleteAt: radDeleteAt,
    };
    scanCase.retention = {
      ...(scanCase.retention || {}),
      hotUntil,
      legalRecordArchiveUntil: legalArchiveUntil,
      storageTier: 'standard_hot',
      paidVaultStatus: scanCase.paidVaultConsented ? 'active' : 'none',
    };

    const items = await ScanItem.find({ case: scanCase._id });
    for (const item of items) {
      if (item.radiologistCopy?.created) {
        item.radiologistCopy.deleteAt = radDeleteAt;
        await item.save();
      }
    }

    // 7. Optional ABHA M2 FHIR R4 Link (only if ABHA consent granted)
    const hasAbhaConsent =
      scanCase.abhaConsented ||
      scanCase.consentRefs?.some((c) => ['abha_link', 'abha_share'].includes(c.consentType) && c.agreed);

    if (hasAbhaConsent) {
      await linkSignedReportToAbhaM2({
        scanCase,
        report,
        patientName: patientDisplayName,
      });
    }

    // 8. Transition status to delivered
    scanCase.status = 'delivered';
    await scanCase.save();

    // 9. Zero-Medical-Detail Notification (Build Plan Step 10: "Your report is ready", NO medical details!)
    try {
      await Notification.create({
        recipient: scanCase.patient,
        type: 'System',
        relatedId: scanCase._id,
        message: `Your OejaScan report (${scanCase.caseNo}) is ready to view in Oeja Vault.`,
        isRead: false,
      });
    } catch (notifErr) {
      console.warn('Could not create notification record:', notifErr.message);
    }

    await recordScanAuditEvent({
      action: 'SIGNED_REPORT_DELIVERED',
      caseId: scanCase._id,
      caseNo: scanCase.caseNo,
      actorUser: report.reviewer,
      actorRole: 'system',
      copyType: 'clinical',
      reason: 'Signed PDF delivered to clinical bucket, Oeja Vault, and patient notified with zero medical details.',
      metadata: {
        vaultRecordId: vaultRecord._id,
        abhaLinked: Boolean(hasAbhaConsent),
        radiologistCopyDeleteAt: radDeleteAt.toISOString(),
        legalRecordArchiveUntil: legalArchiveUntil.toISOString(),
      },
    });

    return {
      success: true,
      case: scanCase,
      report,
      vaultRecordId: vaultRecord._id,
    };
  }
}

export default DeliveryService;
