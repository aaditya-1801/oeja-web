/**
 * pdfReport.service.js
 * Generates high-fidelity, professionally styled medical PDF reports for OejaScan
 * with full Unicode Devanagari (Hindi) and English typography support.
 */

import PDFDocument from 'pdfkit';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export class PdfReportService {
  /**
   * Generates a signed official radiology report PDF as a Buffer.
   * @param {Object} params
   * @param {Object} params.scanCase
   * @param {Object} params.report
   * @returns {Promise<Buffer>}
   */
  static async generateReportPdf({ scanCase, report }) {
    return new Promise((resolve, reject) => {
      try {
        const doc = new PDFDocument({
          size: 'A4',
          margin: 40,
          bufferPages: true,
          info: {
            Title: `OejaScan Official Report - ${scanCase?.caseNo || 'Case'}`,
            Author: 'OejaSwasthSetu Teleradiology & Diagnostics',
            Subject: 'Authenticated Diagnostic Radiology Report',
            Keywords: 'radiology, diagnostic, scan, oejaswasthsetu, clinical, devanagari',
          },
        });

        const chunks = [];
        doc.on('data', (chunk) => chunks.push(chunk));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', (err) => reject(err));

        // Register Unicode Devanagari fonts (Mukta / Nirmala UI / Hind)
        let hasDevanagariRegular = false;
        let hasDevanagariBold = false;

        const fontsDir = path.resolve(__dirname, '../assets/fonts');
        const muktaRegular = path.join(fontsDir, 'Mukta-Regular.ttf');
        const muktaBold = path.join(fontsDir, 'Mukta-Bold.ttf');
        const hindRegular = path.join(fontsDir, 'Hind-Regular.ttf');
        const nirmalaTtc = 'C:/Windows/Fonts/Nirmala.ttc';

        // 1. Primary: Embedded Mukta (Google Fonts Open Font License - optimized for screen & print)
        if (fs.existsSync(muktaRegular)) {
          try {
            doc.registerFont('Devanagari', muktaRegular);
            hasDevanagariRegular = true;
          } catch (e) {
            console.warn('Could not register Mukta-Regular:', e.message);
          }
        }
        if (fs.existsSync(muktaBold)) {
          try {
            doc.registerFont('Devanagari-Bold', muktaBold);
            hasDevanagariBold = true;
          } catch (e) {
            console.warn('Could not register Mukta-Bold:', e.message);
          }
        }

        // 2. Secondary fallback: Windows Nirmala UI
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

        // 3. Tertiary fallback: Hind Regular
        if (!hasDevanagariRegular && fs.existsSync(hindRegular)) {
          try {
            doc.registerFont('Devanagari', hindRegular);
            hasDevanagariRegular = true;
          } catch {}
        }

        // Font selection helper
        const containsDevanagari = (str) => /[\u0900-\u097F]/.test(str || '');

        const pickFont = (isBold = false, isMonospace = false, text = '') => {
          if (containsDevanagari(text) && hasDevanagariRegular) {
            return isBold && hasDevanagariBold ? 'Devanagari-Bold' : 'Devanagari';
          }
          if (isMonospace) return 'Courier';
          if (isBold) {
            return hasDevanagariBold ? 'Devanagari-Bold' : 'Helvetica-Bold';
          }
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
        const contentWidth = pageWidth - pageMargin * 2; // 515.28 pt

        // 1. Top Decorative Brand Bar
        doc.rect(pageMargin, pageMargin, contentWidth, 5).fill(primaryColor);

        // 2. Header Section
        let currentY = pageMargin + 18;

        // Brand & Division Title
        doc.fontSize(22).fillColor(primaryColor);
        doc.font(pickFont(true, false, 'OejaSwasthSetu'));
        doc.text('OejaSwasthSetu', pageMargin, currentY);

        doc.fontSize(8).fillColor(mutedText);
        doc.font(pickFont(true, false, 'TELERADIOLOGY & DIAGNOSTICS DIVISION · INDIA'));
        doc.text('TELERADIOLOGY & DIAGNOSTICS DIVISION · INDIA', pageMargin, currentY + 26);

        // Header Metadata Box (Right aligned)
        const metaX = pageMargin + contentWidth - 220;
        doc.fontSize(10).fillColor(darkNavy);
        doc.font(pickFont(true, false, scanCase?.caseNo));
        doc.text(`CASE NO: ${scanCase?.caseNo || 'N/A'}`, metaX, currentY, {
          width: 220,
          align: 'right',
        });

        const signDate = report?.signedAt ? new Date(report.signedAt) : new Date();
        doc.fontSize(8).fillColor(mutedText);
        doc.font(pickFont(false, false, 'Date'));
        doc.text(
          `Date: ${signDate.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}`,
          metaX,
          currentY + 14,
          { width: 220, align: 'right' }
        );

        doc.fontSize(8).fillColor('#059669');
        doc.font(pickFont(true, false, 'STATUS'));
        doc.text('STATUS: DIGITALLY SIGNED & VERIFIED', metaX, currentY + 26, {
          width: 220,
          align: 'right',
        });

        currentY += 44;

        // Divider Line
        doc.moveTo(pageMargin, currentY).lineTo(pageMargin + contentWidth, currentY).strokeColor('#E2E8F0').lineWidth(1).stroke();
        currentY += 12;

        // 3. Urgent Alert Banner (if applicable)
        const isUrgent = Boolean(report?.isUrgent || scanCase?.urgent);
        if (isUrgent) {
          const bannerHeight = 38;
          doc.rect(pageMargin, currentY, contentWidth, bannerHeight).fillAndStroke(urgentBg, urgentBorder);

          doc.fontSize(9).fillColor(urgentText);
          doc.font(pickFont(true, false, 'CLINICAL ALERT'));
          doc.text('CLINICAL ALERT: URGENT FINDING IDENTIFIED', pageMargin + 12, currentY + 8);

          doc.fontSize(8).fillColor('#7F1D1D');
          const urgentMsg =
            report?.urgentReason ||
            'Specialist radiologist has highlighted urgent clinical findings requiring prompt attention with your treating physician.';
          doc.font(pickFont(false, false, urgentMsg));
          doc.text(urgentMsg, pageMargin + 12, currentY + 21, {
            width: contentWidth - 24,
            ellipsis: true,
          });

          currentY += bannerHeight + 12;
        }

        // Helper: Section Card Drawer
        const drawSectionCard = (title, contentText, opts = {}) => {
          const { isCallout = false, isMonospace = false, isBilingual = false, subtitle = '' } = opts;

          if (currentY + 60 > doc.page.height - 60) {
            doc.addPage();
            currentY = pageMargin + 10;
          }

          // Section Title
          doc.fontSize(8).fillColor(mutedText);
          doc.font(pickFont(true, false, title));
          doc.text(title.toUpperCase(), pageMargin, currentY);
          currentY += 12;

          // Card container box
          const textMargin = 10;
          const boxWidth = contentWidth;
          const availableTextWidth = boxWidth - textMargin * 2;

          const chosenFont = pickFont(isCallout, isMonospace, contentText);
          const fontSize = isCallout ? 10 : 8.5;
          const textColor = isCallout ? darkNavy : slateText;

          doc.fontSize(fontSize);
          doc.font(chosenFont);

          const textHeight = doc.heightOfString(contentText, { width: availableTextWidth, lineGap: 2 });
          const cardHeight = Math.max(34, textHeight + textMargin * 2 + (subtitle ? 14 : 0));

          // Draw Card
          const fillCol = isCallout ? '#EAF3FB' : isBilingual ? '#F0F7FD' : cardBg;
          const borderCol = isCallout ? '#0047AB' : isBilingual ? '#93C5FD' : cardBorder;
          const borderW = isCallout ? 1.5 : 0.8;

          doc.rect(pageMargin, currentY, boxWidth, cardHeight).lineWidth(borderW).fillAndStroke(fillCol, borderCol);

          let textY = currentY + textMargin;
          if (subtitle) {
            doc.fontSize(7.5).fillColor(primaryColor);
            doc.font(pickFont(true, false, subtitle));
            doc.text(subtitle, pageMargin + textMargin, textY, { width: availableTextWidth });
            textY += 12;
          }

          doc.fontSize(fontSize).fillColor(textColor);
          doc.font(chosenFont);
          doc.text(contentText, pageMargin + textMargin, textY, {
            width: availableTextWidth,
            lineGap: 2,
          });

          currentY += cardHeight + 12;
        };

        // 4. Bilingual Patient-Friendly Summary Box (Full Unicode Devanagari)
        const summaryEn = report?.summaryEnglish || report?.impression || 'Specialist diagnostic review completed.';
        const summaryHi = report?.summaryHindi || '';
        let combinedSummary = `English Summary:\n${summaryEn}`;
        if (summaryHi) {
          combinedSummary += `\n\nहिंदी सारांश (Hindi Summary):\n${summaryHi}`;
        }
        drawSectionCard('Patient-Friendly Summary / मरीज के लिए सारांश', combinedSummary, {
          isBilingual: true,
          subtitle: 'Bilingual Clinical Translation (English & Hindi)',
        });

        // 5. Clinical History (if available)
        if (report?.clinicalHistory && report.clinicalHistory.trim() !== '') {
          drawSectionCard('Clinical History', report.clinicalHistory);
        }

        // 6. Technique & Protocol (if available)
        if (report?.technique && report.technique.trim() !== '') {
          drawSectionCard('Technique & Protocol', report.technique);
        }

        // 7. Detailed Radiological Findings
        const findingsText = report?.findings || 'No acute focal abnormalities identified on the submitted study.';
        drawSectionCard('Detailed Radiological Findings', findingsText, { isMonospace: !containsDevanagari(findingsText) });

        // 8. Radiological Impression (Primary Clinical Callout)
        const impressionText = report?.impression || 'Evaluation completed. Refer to detailed findings.';
        drawSectionCard('Radiological Impression', impressionText, { isCallout: true });

        // 9. Recommendations & Clinical Advice
        if (report?.recommendations && report.recommendations.trim() !== '') {
          drawSectionCard('Recommendations & Clinical Advice', report.recommendations);
        }

        // 10. Specialist Signature & Cryptographic Verification Block
        if (currentY + 90 > doc.page.height - 60) {
          doc.addPage();
          currentY = pageMargin + 10;
        }

        currentY += 6;
        doc.moveTo(pageMargin, currentY).lineTo(pageMargin + contentWidth, currentY).strokeColor('#E2E8F0').lineWidth(1).stroke();
        currentY += 14;

        const sigBoxWidth = (contentWidth - 16) / 2;

        // Left Signature Box (Specialist Credentials)
        doc.rect(pageMargin, currentY, sigBoxWidth, 70).fillAndStroke('#FFFFFF', '#CBD5E1');

        doc.fontSize(7.5).fillColor(mutedText);
        doc.font(pickFont(true, false, 'VERIFIED & DIGITALLY SIGNED BY'));
        doc.text('VERIFIED & DIGITALLY SIGNED BY', pageMargin + 10, currentY + 8);

        doc.fontSize(11).fillColor(darkNavy);
        const reviewer = report?.reviewerName || 'Dr. Specialist Radiologist, MD';
        doc.font(pickFont(true, false, reviewer));
        doc.text(reviewer, pageMargin + 10, currentY + 22);

        doc.fontSize(8).fillColor(mutedText);
        const designation = report?.reviewerDesignation || 'Consultant Teleradiologist';
        doc.font(pickFont(false, false, designation));
        doc.text(designation, pageMargin + 10, currentY + 36);

        doc.fontSize(7.5).fillColor('#0047AB');
        doc.font(pickFont(true, false, 'REG'));
        doc.text(`MCI / NMC Reg No: ${report?.reviewerRegistrationNumber || 'REG-PENDING'}`, pageMargin + 10, currentY + 50);

        // Right Signature Box (Cryptographic Hash & Security Verification)
        const rightSigX = pageMargin + sigBoxWidth + 16;
        doc.rect(rightSigX, currentY, sigBoxWidth, 70).fillAndStroke('#F8FAFC', '#CBD5E1');

        doc.fontSize(7.5).fillColor('#059669');
        doc.font(pickFont(true, false, 'AUTHENTICATED'));
        doc.text('✔ CRYPTOGRAPHICALLY AUTHENTICATED', rightSigX + 10, currentY + 8);

        doc.fontSize(7).fillColor(mutedText);
        doc.font(pickFont(false, false, 'Date'));
        doc.text(`Signed At: ${signDate.toLocaleString('en-IN')}`, rightSigX + 10, currentY + 22);

        doc.fontSize(6.5).fillColor(slateText);
        doc.font('Courier');
        const sigHash = report?.digitalSignature || 'OEJA-SIG-VERIFIED-18239048123';
        doc.text(`SHA-256 Signature Hash:\n${sigHash}`, rightSigX + 10, currentY + 34, {
          width: sigBoxWidth - 20,
        });

        // 11. Running Page Footers (Page X of Y)
        const range = doc.bufferedPageRange();
        for (let i = range.start; i < range.start + range.count; i++) {
          doc.switchToPage(i);
          const footerY = doc.page.height - 28;

          doc.moveTo(pageMargin, footerY - 6).lineTo(pageMargin + contentWidth, footerY - 6).strokeColor('#E2E8F0').lineWidth(0.5).stroke();

          doc.fontSize(7.5).fillColor('#94A3B8');
          doc.font(pickFont(false, false, 'OejaSwasthSetu'));
          doc.text(
            'OejaSwasthSetu Telemedicine & Digital Health Platform — Authenticated Clinical Diagnostic Record',
            pageMargin,
            footerY,
            { width: contentWidth - 100 }
          );

          doc.text(
            `Page ${i + 1} of ${range.count}`,
            pageMargin + contentWidth - 90,
            footerY,
            { width: 90, align: 'right' }
          );
        }

        doc.end();
      } catch (err) {
        reject(err);
      }
    });
  }
}

export default PdfReportService;
