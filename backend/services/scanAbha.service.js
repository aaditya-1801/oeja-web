import crypto from 'crypto';
import CareContext from '../models/CareContext.js';
import { recordScanAuditEvent } from './scanAudit.service.js';

const ABHA_ADDRESS_REGEX = /^[a-zA-Z0-9._-]{3,50}@(abdm|sbx)$/i;
const ABHA_NUMBER_REGEX = /^(\d{2}-?\d{4}-?\d{4}-?\d{4})$/;

/**
 * Step 1 (ABDM M1): Optional ABHA verification/validation.
 * Service is NEVER refused if ABHA is not provided (Build Plan Slide 33).
 */
export function verifyAbhaM1({ abhaAddress = '', abhaNumber = '' }) {
  const cleanAddr = String(abhaAddress || '').trim().toLowerCase();
  const cleanNum = String(abhaNumber || '').trim();

  if (!cleanAddr && !cleanNum) {
    return { provided: false, verified: false, abhaAddress: '', abhaNumber: '' };
  }

  const addrValid = cleanAddr ? ABHA_ADDRESS_REGEX.test(cleanAddr) : true;
  const numValid = cleanNum ? ABHA_NUMBER_REGEX.test(cleanNum) : true;

  if (!addrValid || !numValid) {
    const err = new Error(
      'Invalid ABHA format. Provide a 14-digit ABHA Number (XX-XXXX-XXXX-XXXX) and/or ABHA Address (name@abdm).'
    );
    err.statusCode = 400;
    throw err;
  }

  return {
    provided: true,
    verified: true,
    abhaAddress: cleanAddr,
    abhaNumber: cleanNum,
    milestone: 'M1',
  };
}

/**
 * Step 10 (ABDM M2): Build FHIR R4 DiagnosticReport bundle & link CareContext.
 * Data remains stored with Oeja; doctor views require per-request patient approval.
 */
export async function linkSignedReportToAbhaM2({ scanCase, report, patientName = '' }) {
  const careContextRef = `CC-${scanCase.caseNo}`;
  const fhirResourceId = `diag-rep-${crypto.randomBytes(6).toString('hex')}`;

  const fhirBundle = {
    resourceType: 'Bundle',
    id: `bundle-${scanCase.caseNo}`,
    type: 'document',
    timestamp: (report.signedAt || new Date()).toISOString(),
    entry: [
      {
        resource: {
          resourceType: 'DiagnosticReport',
          id: fhirResourceId,
          status: 'final',
          category: [
            {
              coding: [
                {
                  system: 'http://terminology.hl7.org/CodeSystem/v2-0074',
                  code: 'RAD',
                  display: 'Radiology',
                },
              ],
            },
          ],
          code: {
            text: `OejaScan Second-Opinion Radiology Report (${scanCase.safetyCheck?.detectedModality || 'RAD'})`,
          },
          subject: {
            display: patientName || scanCase.oejaCode || scanCase.caseNo,
            identifier: {
              system: 'https://healthid.abdm.gov.in',
              value: scanCase.abhaLink?.abhaAddress || scanCase.abhaLink?.abhaNumber || scanCase.caseNo,
            },
          },
          effectiveDateTime: (report.signedAt || new Date()).toISOString(),
          performer: [
            {
              display: `${report.reviewerName} (${report.reviewerQualification || 'Radiologist'})`,
              identifier: {
                system: 'https://hpr.abdm.gov.in',
                value: report.reviewerHprId || report.reviewerRegistrationNumber || 'HPR-VERIFIED',
              },
            },
          ],
          conclusion: report.impression,
          presentedForm: [
            {
              contentType: 'application/pdf',
              title: `OejaScan-Report-${scanCase.caseNo}.pdf`,
            },
          ],
        },
      },
    ],
  };

  let careContext = await CareContext.findOne({ careContextReference: careContextRef });
  if (!careContext) {
    careContext = new CareContext({
      patient: scanCase.patient,
      case: scanCase._id,
      careContextReference: careContextRef,
      display: `OejaScan Second-Opinion Report - ${scanCase.caseNo}`,
      abhaAddress: scanCase.abhaLink?.abhaAddress || '',
      abhaNumber: scanCase.abhaLink?.abhaNumber || '',
      abdmMilestone: 'M2',
      fhirResourceType: 'DiagnosticReport',
      fhirResourceId,
      fhirBundle,
      status: 'linked',
      linkedAt: new Date(),
    });
  } else {
    careContext.fhirResourceId = fhirResourceId;
    careContext.fhirBundle = fhirBundle;
    careContext.status = 'linked';
    careContext.linkedAt = new Date();
  }
  await careContext.save();

  scanCase.careContextRef = careContextRef;
  scanCase.abhaLink = {
    ...(scanCase.abhaLink || {}),
    linkedM2: true,
    fhirDiagnosticReportId: fhirResourceId,
  };
  await scanCase.save();

  await recordScanAuditEvent({
    action: 'ABHA_FHIR_REPORT_LINKED',
    caseId: scanCase._id,
    caseNo: scanCase.caseNo,
    actorUser: scanCase.patient,
    actorRole: 'system',
    copyType: 'clinical',
    reason: 'Linked signed DiagnosticReport (FHIR R4) via ABDM M2',
    metadata: { careContextRef, fhirResourceId },
  });

  return careContext;
}

export default {
  verifyAbhaM1,
  linkSignedReportToAbhaM2,
};
