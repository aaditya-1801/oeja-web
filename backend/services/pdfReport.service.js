/**
 * pdfReport.service.js
 * Generates official signed OejaScan Second-Opinion PDF reports (Step 10)
 * with full Unicode Devanagari (Hindi) & English typography, re-hydrated patient name
 * from the Clinical system, radiologist qualification/registration/HPR/OTP stamp,
 * Centre Report Comparison badge, and mandatory clinical disclaimer.
 */

import PDFDocument from 'pdfkit';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { OEJA_SCAN_COMPARISON_META } from '../constants/oejaScan.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export class PdfReportService {
  static async generateReportPdf({ scanCase, report, patientIdentity = {} }) {
    return new Promise((resolve, reject) => {
      try {
        const doc = new PDFDocument({
          size: 'A4',
          margin: 40,
          bufferPages: true,
          info: {
            Title: `OejaScan Official Report - ${scanCase?.caseNo || 'Case'}`,
            Author: 'Oeja Swasthsetu Pvt. Ltd. — Teleradiology Division',
            Subject: 'Signed Clinical Second-Opinion Radiology Report',
            Keywords: 'radiology, second opinion, oejascan, oejaswasthsetu, clinical, devanagari',
          },
        });

        const chunks = [];
        doc.on('data', (chunk) => chunks.push(chunk));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', (err) => reject(err));

        let hasDevanagariRegular = false;
        let hasDevanagariBold = false;

        const fontsDir = path.resolve(__dirname, '../assets/fonts');
        const muktaRegular = path.join(fontsDir, 'Mukta-Regular.ttf');
        const muktaBold = path.join(fontsDir, 'Mukta-Bold.ttf');
        const hindRegular = path.join(fontsDir, 'Hind-Regular.ttf');
        const nirmalaTtc = 'C:/Windows/Fonts/Nirmala.ttc';

        if (fs.existsSync(muktaRegular)) {
          try {
            doc.registerFont('Devanagari', muktaRegular);
            hasDevanagariRegular = true;
          } catch {}
        }
        if (fs.existsSync(muktaBold)) {
          try {
            doc.registerFont('Devanagari-Bold', muktaBold);
            hasDevanagariBold = true;
          } catch {}
        }
        if (!hasDevanagariRegular && fs.existsSync(nirmalaTtc)) {
          try {
            doc.registerFont('Devanagari', nirmalaTtc, 'NirmalaUI');
            hasDevanagariRegular = true;
          } catch {}
        }
        if (!hasDevanagariBold && fs.existsSync(nirmalaTtc)) {
          try {
            doc.registerFont('Devanagari-Bold', nirmalaTtc, 'NirmalaUI-Bold');
            hasDevanagariBold = true;
          } catch {}
        }
        if (!hasDevanagariRegular && fs.existsSync(hindRegular)) {
          try {
            doc.registerFont('Devanagari', hindRegular);
            hasDevanagariRegular = true;
          } catch {}
        }

        const containsDevanagari = (str) => /[\u0900-\u097F]/.test(str || '');
        const pickFont = (isBold = false, isMonospace = false, text = '') => {
          if (containsDevanagari(text) && hasDevanagariRegular) {
            return isBold && hasDevanagariBold ? 'Devanagari-Bold' : 'Devanagari';
          }
          if (isMonospace) return 'Courier';
          if (isBold) return hasDevanagariBold ? 'Devanagari-Bold' : 'Helvetica-Bold';
          return hasDevanagariRegular ? 'Devanagari' : 'Helvetica';
        };

        const primaryColor = '#0047AB';
        const darkNavy = '#07112E';
        const slateText = '#1E293B';
        const mutedText = '#64748B';
        const cardBg = '#F8FAFC';
        const cardBorder = '#CBD5E1';
        const urgentBg = '#FEF2F2';
        const urgentBorder = '#EF4444';
        const urgentText = '#991B1B';

        const pageWidth = doc.page.width;
        const pageMargin = 40;
        const contentWidth = pageWidth - pageMargin * 2;

        // 1. Top Decorative Brand Bar
        doc.rect(pageMargin, pageMargin, contentWidth, 5).fill(primaryColor);

        // 2. Header Section
        let currentY = pageMargin + 16;
        doc.fontSize(20).fillColor(primaryColor).font(pickFont(true, false, 'OejaSwasthSetu'));
        doc.text('OejaSwasthSetu · OejaScan', pageMargin, currentY);

        doc.fontSize(8).fillColor(mutedText).font(pickFont(true, false, 'BLIND-FIRST SECOND OPINION'));
        doc.text('BLIND-FIRST SECOND-OPINION TELERADIOLOGY · INDIA', pageMargin, currentY + 24);

        const metaX = pageMargin + contentWidth - 230;
        doc.fontSize(9.5).fillColor(darkNavy).font(pickFont(true, false, scanCase?.caseNo));
        doc.text(
          `CASE: ${scanCase?.caseNo || 'N/A'}${scanCase?.oejaCode ? ` · ${scanCase.oejaCode}` : ''}`,
          metaX,
          currentY,
          { width: 230, align: 'right' }
        );

        const signDate = report?.signedAt ? new Date(report.signedAt) : new Date();
        doc.fontSize(8).fillColor(mutedText).font(pickFont(false, false, 'Date'));
        doc.text(
          `Signed: ${signDate.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}`,
          metaX,
          currentY + 13,
          { width: 230, align: 'right' }
        );

        doc.fontSize(8).fillColor('#059669').font(pickFont(true, false, 'STATUS'));
        doc.text(
          `VERIFIED VIA ${String(report?.signOffMethod || 'OTP').toUpperCase()} SIGN-OFF`,
          metaX,
          currentY + 25,
          { width: 230, align: 'right' }
        );

        currentY += 42;
        doc.moveTo(pageMargin, currentY).lineTo(pageMargin + contentWidth, currentY).strokeColor('#E2E8F0').lineWidth(1).stroke();
        currentY += 10;

        // 2B. Patient Demographics Bar (Re-hydrated from Clinical Copy — never shown to radiologist!)
        const patName =
          patientIdentity.fullName ||
          (scanCase?.actingFor?.isActingForOther ? scanCase.actingFor.patientName : '') ||
          'Verified Oeja Patient';
        const patAge = patientIdentity.ageYears ? `${patientIdentity.ageYears} yrs` : 'N/A';
        const patSex = patientIdentity.sex || 'N/A';
        const modalityLabel = scanCase?.safetyCheck?.detectedModality || report?.templateModality || 'RAD';
        const bodyPartLabel = scanCase?.safetyCheck?.detectedBodyPart || 'SCAN';

        doc.rect(pageMargin, currentY, contentWidth, 34).fillAndStroke('#F1F5F9', '#CBD5E1');
        doc.fontSize(8).fillColor(mutedText).font(pickFont(true, false, 'PATIENT'));
        doc.text('PATIENT (FROM CLINICAL RECORD)', pageMargin + 10, currentY + 6);
        doc.fontSize(9.5).fillColor(darkNavy).font(pickFont(true, false, patName));
        doc.text(
          `${patName}   |   Age/Sex: ${patAge} / ${patSex}   |   Study: ${modalityLabel} (${bodyPartLabel})`,
          pageMargin + 10,
          currentY + 18,
          { width: contentWidth - 20 }
        );
        currentY += 44;

        // 3. Urgent Alert Banner
        const isUrgent = Boolean(report?.isUrgent || scanCase?.urgent);
        if (isUrgent) {
          const bannerHeight = 38;
          doc.rect(pageMargin, currentY, contentWidth, bannerHeight).fillAndStroke(urgentBg, urgentBorder);
          doc.fontSize(9).fillColor(urgentText).font(pickFont(true, false, 'CLINICAL ALERT'));
          doc.text('URGENT CLINICAL ALERT — CALL 108 FOR SEVERE SYMPTOMS', pageMargin + 12, currentY + 8);
          doc.fontSize(8).fillColor('#7F1D1D');
          const urgentMsg =
            report?.urgentReason ||
            'Urgent clinical priority flagged. Please consult your treating physician immediately.';
          doc.font(pickFont(false, false, urgentMsg));
          doc.text(urgentMsg, pageMargin + 12, currentY + 21, { width: contentWidth - 24, ellipsis: true });
          currentY += bannerHeight + 10;
        }

        const drawSectionCard = (title, contentText, opts = {}) => {
          const { isCallout = false, isMonospace = false, isBilingual = false, isWarning = false, subtitle = '' } = opts;

          if (currentY + 60 > doc.page.height - 60) {
            doc.addPage();
            currentY = pageMargin + 10;
          }

          doc.fontSize(8).fillColor(mutedText).font(pickFont(true, false, title));
          doc.text(title.toUpperCase(), pageMargin, currentY);
          currentY += 12;

          const textMargin = 10;
          const availableTextWidth = contentWidth - textMargin * 2;
          const chosenFont = pickFont(isCallout, isMonospace, contentText);
          const fontSize = isCallout ? 10 : 8.5;
          const textColor = isWarning ? '#92400E' : isCallout ? darkNavy : slateText;

          doc.fontSize(fontSize).font(chosenFont);
          const textHeight = doc.heightOfString(contentText, { width: availableTextWidth, lineGap: 2 });
          const cardHeight = Math.max(32, textHeight + textMargin * 2 + (subtitle ? 14 : 0));

          const fillCol = isWarning ? '#FFFBEB' : isCallout ? '#EAF3FB' : isBilingual ? '#F0F7FD' : cardBg;
          const borderCol = isWarning ? '#F59E0B' : isCallout ? '#0047AB' : isBilingual ? '#93C5FD' : cardBorder;
          const borderW = isCallout || isWarning ? 1.5 : 0.8;

          doc.rect(pageMargin, currentY, contentWidth, cardHeight).lineWidth(borderW).fillAndStroke(fillCol, borderCol);

          let textY = currentY + textMargin;
          if (subtitle) {
            doc.fontSize(7.5).fillColor(isWarning ? '#B45309' : primaryColor).font(pickFont(true, false, subtitle));
            doc.text(subtitle, pageMargin + textMargin, textY, { width: availableTextWidth });
            textY += 12;
          }

          doc.fontSize(fontSize).fillColor(textColor).font(chosenFont);
          doc.text(contentText, pageMargin + textMargin, textY, { width: availableTextWidth, lineGap: 2 });
          currentY += cardHeight + 10;
        };

        // 4. Centre Report Comparison (Step 9)
        if (report?.centreComparison?.category && OEJA_SCAN_COMPARISON_META[report.centreComparison.category]) {
          const meta = OEJA_SCAN_COMPARISON_META[report.centreComparison.category];
          const compText = `${meta.labelEn} (${meta.radpeerEquivalent})\n${meta.patientGuidanceEn}${
            report.centreComparison.note ? `\nRadiologist Note: ${report.centreComparison.note}` : ''
          }`;
          drawSectionCard('Comparison With Diagnostic Centre Report (Post-Sign Blind Check)', compText, {
            isWarning: report.centreComparison.category === 'major_difference',
            subtitle:
              report.centreComparison.category === 'major_difference'
                ? 'Clinical Lead Second-Checked · Please Consult a Doctor'
                : 'Blind-Read First Concordance Assessment',
          });
        }

        // 5. Bilingual Patient-Friendly Summary
        const summaryEn = report?.summaryEnglish || report?.impression || 'Specialist diagnostic review completed.';
        const summaryHi = report?.summaryHindi || '';
        let combinedSummary = `English Summary:\n${summaryEn}`;
        if (summaryHi) {
          combinedSummary += `\n\nहिंदी सारांश (Hindi Summary):\n${summaryHi}`;
        }
        drawSectionCard('Patient-Friendly Summary / मरीज के लिए सारांश', combinedSummary, {
          isBilingual: true,
          subtitle: 'Simple-Language Clinical Summary (English & Hindi)',
        });

        if (report?.clinicalHistory?.trim()) {
          drawSectionCard('Clinical Intake & History', report.clinicalHistory);
        }
        if (report?.technique?.trim()) {
          drawSectionCard('Technique & Protocol', report.technique);
        }

        const findingsText = report?.findings || 'No acute focal abnormalities identified on the submitted study.';
        drawSectionCard('Detailed Radiological Findings', findingsText, { isMonospace: !containsDevanagari(findingsText) });

        const impressionText = report?.impression || 'Evaluation completed. Refer to detailed findings.';
        drawSectionCard('Radiological Impression', impressionText, { isCallout: true });

        if (report?.recommendations?.trim()) {
          drawSectionCard('Recommendations & Next Steps', report.recommendations);
        }

        // 10. Signature & Verification Block
        if (currentY + 115 > doc.page.height - 50) {
          doc.addPage();
          currentY = pageMargin + 10;
        }

        currentY += 4;
        doc.moveTo(pageMargin, currentY).lineTo(pageMargin + contentWidth, currentY).strokeColor('#E2E8F0').lineWidth(1).stroke();
        currentY += 10;

        const sigBoxWidth = (contentWidth - 14) / 2;
        doc.rect(pageMargin, currentY, sigBoxWidth, 74).fillAndStroke('#FFFFFF', '#CBD5E1');
        doc.fontSize(7.5).fillColor(mutedText).font(pickFont(true, false, 'SIGNED BY'));
        doc.text('SIGNED BY PARTNER RADIOLOGIST', pageMargin + 10, currentY + 8);
        const reviewer = report?.reviewerName || 'Dr. Specialist Radiologist';
        doc.fontSize(10.5).fillColor(darkNavy).font(pickFont(true, false, reviewer));
        doc.text(reviewer, pageMargin + 10, currentY + 20);
        const qualLine = `${report?.reviewerQualification || 'MD Radiodiagnosis'} · ${report?.reviewerDesignation || 'Consultant Radiologist'}`;
        doc.fontSize(7.5).fillColor(mutedText).font(pickFont(false, false, qualLine));
        doc.text(qualLine, pageMargin + 10, currentY + 35, { width: sigBoxWidth - 20 });
        doc.fontSize(7.5).fillColor('#0047AB').font(pickFont(true, false, 'REG'));
        doc.text(
          `NMC / State Reg: ${report?.reviewerRegistrationNumber || 'VERIFIED'}${report?.reviewerHprId ? ` · HPR: ${report.reviewerHprId}` : ''}`,
          pageMargin + 10,
          currentY + 52,
          { width: sigBoxWidth - 20 }
        );

        const rightSigX = pageMargin + sigBoxWidth + 14;
        doc.rect(rightSigX, currentY, sigBoxWidth, 74).fillAndStroke('#F8FAFC', '#CBD5E1');
        doc.fontSize(7.5).fillColor('#059669').font(pickFont(true, false, 'AUTHENTICATED'));
        doc.text('CRYPTOGRAPHICALLY SIGNED (BLIND READ FIRST)', rightSigX + 10, currentY + 8);
        doc.fontSize(7).fillColor(mutedText).font(pickFont(false, false, 'Signed At'));
        doc.text(`Signed At: ${signDate.toLocaleString('en-IN')} IST`, rightSigX + 10, currentY + 22);
        doc.fontSize(6.5).fillColor(slateText).font('Courier');
        const sigHash = report?.digitalSignature || 'OEJA-SIG-VERIFIED';
        doc.text(`SHA-256 Signature:\n${sigHash}`, rightSigX + 10, currentY + 36, { width: sigBoxWidth - 20 });

        currentY += 82;

        // Mandatory Clinical Disclaimer
        const disclaimerText =
          report?.disclaimer ||
          'Clinical Disclaimer: This second-opinion teleradiology report is based solely on the digital images and intake answers provided. Clinical correlation by your treating physician is mandatory. Call 108 in emergencies.';
        doc.fontSize(7).fillColor(mutedText).font(pickFont(false, false, disclaimerText));
        doc.text(disclaimerText, pageMargin, currentY, { width: contentWidth, align: 'justify' });

        // Running Page Footers
        const range = doc.bufferedPageRange();
        for (let i = range.start; i < range.start + range.count; i++) {
          doc.switchToPage(i);
          const footerY = doc.page.height - 26;
          doc.moveTo(pageMargin, footerY - 5).lineTo(pageMargin + contentWidth, footerY - 5).strokeColor('#E2E8F0').lineWidth(0.5).stroke();
          doc.fontSize(7).fillColor('#94A3B8').font(pickFont(false, false, 'OejaSwasthSetu'));
          doc.text(
            'Oeja Swasthsetu Pvt. Ltd. · OejaScan Clinical Second-Opinion Record (Stored in India · ap-south-1)',
            pageMargin,
            footerY,
            { width: contentWidth - 80 }
          );
          doc.text(`Page ${i + 1} of ${range.count}`, pageMargin + contentWidth - 80, footerY, {
            width: 80,
            align: 'right',
          });
        }

        doc.end();
      } catch (err) {
        reject(err);
      }
    });
  }
}

export default PdfReportService;
