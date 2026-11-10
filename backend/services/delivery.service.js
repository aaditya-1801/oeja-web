/**
 * delivery.service.js
 * Triggered after specialist (radiologist) sign-off.
 * Generates signed report artifacts, bilingual summaries, stores in Vault,
 * links ABHA CareContext if consented, archives, and emits generic patient notification.
 */

import storageService from './storage.service.js';
import pdfReportService from './pdfReport.service.js';
import ScanCase from '../models/ScanCase.js';
import RadiologyReport from '../models/RadiologyReport.js';
import MedicalRecord from '../models/MedicalRecord.js';
import CareContext from '../models/CareContext.js';
import Notification from '../models/Notification.js';

export class DeliveryService {
  /**
   * Deliver the signed case to patient vault & archive
   * @param {string} caseId
   */
  static async deliverCase(caseId) {
    const scanCase = await ScanCase.findById(caseId);
    if (!scanCase) throw new Error(`ScanCase ${caseId} not found`);

    const report = await RadiologyReport.findOne({ case: scanCase._id, status: 'signed' });
    if (!report) throw new Error(`No signed RadiologyReport found for case ${caseId}`);

    // 1. Generate Bilingual Patient-Friendly Summaries
    const isUrgent = report.isUrgent;
    const summaryEnglish =
      report.summaryEnglish ||
      `Radiologist Assessment: ${report.impression}. Recommendations: ${report.recommendations || 'Follow up with your treating physician.'}${isUrgent ? ' [CLINICALLY URGENT: Prompt medical attention advised]' : ''}`;

    const summaryHindi =
      report.summaryHindi ||
      `रेडियोलॉजिस्ट रिपोर्ट: ${report.impression}। डॉक्टर की सलाह: ${report.recommendations || 'कृपया अपने परामर्शदाता चिकित्सक से संपर्क करें।'}${isUrgent ? ' [अत्यावश्यक: कृपया तुरंत चिकित्सक से संपर्क करें]' : ''}`;

    report.summaryEnglish = summaryEnglish;
    report.summaryHindi = summaryHindi;

    // 2. High-Fidelity Official PDF Report Artifact Generation
    let reportPdfContent;
    try {
      reportPdfContent = await pdfReportService.generateReportPdf({ scanCase, report });
    } catch (pdfErr) {
      console.warn('PDFKit generation fallback:', pdfErr.message);
      reportPdfContent = Buffer.from(
        `%PDF-1.4\nOEJASWASTHSETU MEDICAL RADIOLOGY REPORT\nCase Number: ${scanCase.caseNo}\nDate: ${report.signedAt || new Date().toISOString()}\nSpecialist: ${report.reviewerName} (${report.reviewerDesignation})\n`
      );
    }

    const pdfKey = `reports/${scanCase.caseNo}/OejaScan-Report-${scanCase.caseNo}.pdf`;
    await storageService.saveFile(storageService.buckets.VAULT, pdfKey, reportPdfContent);
    report.pdfUrl = storageService.generateSignedUrl(storageService.buckets.VAULT, pdfKey, 1440); // 24-hour signed link
    await report.save();

    // 3. Store into Patient Health Vault (MedicalRecord)
    const vaultRecord = new MedicalRecord({
      patient: scanCase.patient,
      fileUrl: report.pdfUrl,
      recordType: 'Uploaded Document',
      condition: report.impression.substring(0, 80),
      diagnosis: report.impression,
      doctorNotes: `Specialist Report by ${report.reviewerName} (${report.reviewerRegistrationNumber}): ${report.impression}`,
      notes: summaryEnglish,
    });
    await vaultRecord.save();

    scanCase.vaultRecordId = vaultRecord._id;
    scanCase.savedToVault = true;

    // 4. Link ABHA CareContext if consent was granted
    const hasAbhaConsent = scanCase.consentRefs?.some((c) => c.consentType === 'abha_share' && c.agreed);
    if (hasAbhaConsent) {
      const careContextRef = `CC-${scanCase.caseNo}`;
      const careContext = new CareContext({
        patient: scanCase.patient,
        case: scanCase._id,
        careContextReference: careContextRef,
        display: `Radiology Consultation - ${scanCase.caseNo}`,
        status: 'linked',
      });
      await careContext.save();
      scanCase.careContextRef = careContextRef;
    }

    // 5. Transition status to 'delivered'
    scanCase.status = 'delivered';
    await scanCase.save();

    // 6. Generic Notification (Zero medical details in notification per Blueprint)
    try {
      await Notification.create({
        user: scanCase.patient,
        message: `Your Oeja diagnostic scan report (${scanCase.caseNo}) is ready to view in your secure dashboard.`,
        isRead: false,
      });
    } catch (notifErr) {
      console.warn('Could not create notification record:', notifErr.message);
    }

    return {
      success: true,
      case: scanCase,
      report,
      vaultRecordId: vaultRecord._id,
    };
  }
}

export default DeliveryService;
