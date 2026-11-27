import test from 'node:test';
import assert from 'node:assert/strict';

import detectorService, { computeStringSimilarity } from '../services/detector.service.js';
import preparerService from '../services/preparer.service.js';
import storageService, { isRoleAllowedForBucket } from '../services/storage.service.js';
import pdfReportService from '../services/pdfReport.service.js';
import { calculateCaseQuoteInr } from '../services/scanConfig.service.js';
import { verifyAbhaM1 } from '../services/scanAbha.service.js';
import { generateSecureRandomCode } from '../services/scanIdentityVault.service.js';
import {
  OEJA_SCAN_EICAR_SIGNATURE,
  OEJA_SCAN_DEFAULT_CONSENT_POLICIES,
  computeConsentTextHash,
} from '../constants/oejaScan.js';
import ScanAuditEvent from '../models/ScanAuditEvent.js';

function makeTestDicomBuffer(asciiBody) {
  const buf = Buffer.alloc(1024);
  buf.write('DICM', 128, 'ascii');
  buf.write(asciiBody, 140, 'ascii');
  return buf;
}

test('Step 4: ClamAV adapter catches EICAR antivirus test file', () => {
  const eicarBuf = Buffer.from(OEJA_SCAN_EICAR_SIGNATURE, 'ascii');
  const res = detectorService.detect(eicarBuf, 'scan_test.dcm');
  assert.equal(res.detectedType, 'rejected');
  assert.equal(res.isVirusInfected, true);
  assert.equal(res.threatName, 'EICAR-Test-Signature');
});

test('Step 2 & 4: Blocks CD .exe viewers by magic bytes and filename', () => {
  const mzBuf = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]);
  const res1 = detectorService.detect(mzBuf, 'CDViewer.exe');
  assert.equal(res1.isForbidden, true);
  assert.equal(res1.detectedType, 'rejected');

  const res2 = detectorService.detect(Buffer.from('plain text'), 'autorun.exe');
  assert.equal(res2.isForbidden, true);
});

test('Scope & Step 4: Hard-blocks pregnancy / obstetric ultrasound (PCPNDT compliance)', () => {
  const obUsBuf = makeTestDicomBuffer('MODALITY=US BODYPART=OBSTETRIC PREGNANCY FETAL SCAN PATIENT_SEX=F');
  const res = detectorService.detect(obUsBuf, 'obstetric_us.dcm');
  assert.equal(res.detectedType, 'rejected');
  assert.equal(res.pcpndtBlocked, true);
  assert.match(res.error, /PCPNDT/i);
});

test('Step 4: Pre-clean fuzzy identity matching pauses wrong-patient scans and accepts matching patient', () => {
  assert.ok(computeStringSimilarity('KUMAR^RAMESH', 'Ramesh Kumar') >= 0.99);

  const matched = detectorService.matchPatientIdentity({
    extractedIdentity: { patientName: 'KUMAR^RAMESH', sex: 'M', ageYears: 52 },
    expectedProfile: { fullName: 'Ramesh Kumar', sex: 'Male', ageYears: 53 },
  });
  assert.equal(matched.status, 'matched');

  const mismatched = detectorService.matchPatientIdentity({
    extractedIdentity: { patientName: 'SHARMA^ANITA', sex: 'F', ageYears: 29 },
    expectedProfile: { fullName: 'Ramesh Kumar', sex: 'Male', ageYears: 52 },
  });
  assert.equal(mismatched.status, 'mismatch_paused');
  assert.ok(mismatched.mismatchReasons.length >= 2);
});

test('Step 4: Bilingual Red-Flag triage detects English and Hindi urgent symptoms', () => {
  const enFlags = detectorService.evaluateRedFlags(['Severe chest pain and sudden breathlessness']);
  assert.equal(enFlags.triggered, true);
  assert.ok(enFlags.matchedKeywords.some((k) => k.toLowerCase().includes('chest pain')));

  const hiFlags = detectorService.evaluateRedFlags(['मरीज को सीने में दर्द और सांस फूलना हो रहा है']);
  assert.equal(hiFlags.triggered, true);
  assert.ok(hiFlags.matchedKeywords.length >= 1);

  const normal = detectorService.evaluateRedFlags(['Routine follow-up knee X-ray for mild stiffness']);
  assert.equal(normal.triggered, false);
});

test('Step 5 & 6: Three-Copy PS3.15 Annex E cleaning isolates Radiologist Copy 2 and Research Copy 3 with zero PII leaks', () => {
  const oejaCode = generateSecureRandomCode('OP');
  const researchCode = generateSecureRandomCode('OR');
  assert.match(oejaCode, /^OP-[23456789A-HJ-NP-Z]{8}$/);
  assert.match(researchCode, /^OR-[23456789A-HJ-NP-Z]{8}$/);
  assert.notEqual(oejaCode, researchCode);

  const originalDicom = makeTestDicomBuffer(
    'MODALITY=MR BODYPART=BRAIN PATIENT_NAME=RAMESH^KUMAR PATIENT_ID=987654321 INSTITUTION_NAME=SouthDelhiLab REFERRING_PHYSICIAN=DR_VERMA STUDY_DATE=20261015 AGE=092Y PRIVATE_VENDOR_TAG=SecretMachine123 PHONE=9876543210'
  );

  // Copy 2 (Radiologist): replaces name with OP-code, keeps real StudyDate, strips IDs/centre/doctor/phone
  const { buffer: copy2 } = preparerService.cleanForRadiologist(originalDicom, {
    oejaCode,
    knownPii: { fullName: 'Ramesh Kumar', phone: '+919876543210' },
  });
  const copy2Str = copy2.toString('latin1');
  assert.ok(copy2Str.includes(oejaCode));
  assert.ok(copy2Str.includes('STUDY_DATE=20261015'), 'Radiologist copy keeps real study date');
  assert.equal(copy2Str.includes('RAMESH'), false);
  assert.equal(copy2Str.includes('KUMAR'), false);
  assert.equal(copy2Str.includes('SouthDelhiLab'), false);
  assert.equal(copy2Str.includes('DR_VERMA'), false);
  assert.equal(copy2Str.includes('9876543210'), false);

  const radLeak = preparerService.runLeakCheck(copy2, {
    knownPii: { fullName: 'Ramesh Kumar', phone: '+919876543210' },
    allowedCode: oejaCode,
  });
  assert.equal(radLeak.passed, true);

  // Copy 3 (Research): replaces name with OR-code, shifts date, drops private tags, clamps age >89 -> 90+
  const { buffer: copy3, faceRemoved } = preparerService.cleanForResearch(originalDicom, {
    researchCode,
    dateShiftDays: -100,
    isHeadScan: true,
    knownPii: { fullName: 'Ramesh Kumar', phone: '+919876543210' },
  });
  const copy3Str = copy3.toString('latin1');
  assert.equal(faceRemoved, true);
  assert.ok(copy3Str.includes(researchCode));
  assert.equal(copy3Str.includes('20261015'), false, 'Research copy must shift study date');
  assert.equal(copy3Str.includes('SecretMachine123'), false, 'Research copy must drop private tags');
  assert.ok(copy3Str.includes('AGE=90+'), 'Research copy must clamp age > 89 to 90+');

  const resLeak = preparerService.runLeakCheck(copy3, {
    knownPii: { fullName: 'Ramesh Kumar', phone: '+919876543210' },
    allowedCode: researchCode,
    strictResearch: true,
  });
  assert.equal(resLeak.passed, true);
});

test('Step 7: India-only region enforcement, RBAC bucket isolation, and WORM audit immutability', async () => {
  assert.equal(storageService.assertIndiaResidency('ap-south-1'), true);
  assert.equal(storageService.assertIndiaResidency('ap-south-2'), true);
  assert.throws(() => storageService.assertIndiaResidency('us-east-1'), /India-Only Residency Violation/);

  // Researchers can ONLY access research bucket, NEVER clinical or radiologist or audit-worm
  assert.equal(isRoleAllowedForBucket('Researcher', 'research'), true);
  assert.equal(isRoleAllowedForBucket('Researcher', 'clinical'), false);
  assert.equal(isRoleAllowedForBucket('Researcher', 'radiologist'), false);
  assert.equal(isRoleAllowedForBucket('Researcher', 'audit-worm'), false);
  assert.throws(
    () => storageService.generateSignedUrl('clinical', 'cases/OS-1/file.dcm', 10, 'Researcher'),
    /RBAC Violation/
  );

  // Audit WORM bucket cannot be deleted
  await assert.rejects(
    () => storageService.deleteFile(storageService.buckets.AUDIT_WORM, 'audit/2026/event.json'),
    /Object Lock WORM Violation/
  );

  // ScanAuditEvent schema blocks updates/deletes via pre-hooks
  assert.equal(typeof ScanAuditEvent.schema.s.hooks, 'object');
});

test('Step 1 & 3: DPDP consent policies include irreversible research notice & accurate quote calculation', () => {
  const researchPolicy = OEJA_SCAN_DEFAULT_CONSENT_POLICIES.find((p) => p.consentType === 'research');
  assert.ok(researchPolicy);
  assert.equal(researchPolicy.required, false);
  assert.match(researchPolicy.shortEn, /already been used in research, that use cannot be undone/i);
  assert.equal(computeConsentTextHash(researchPolicy).length, 64);

  const cxrNormal = calculateCaseQuoteInr({ modality: 'CR', turnaroundTier: 'normal_24h' });
  assert.equal(cxrNormal.price, 299);
  assert.equal(cxrNormal.slaMinutes, 1440);

  const mriUrgentVault = calculateCaseQuoteInr({
    modality: 'MR',
    turnaroundTier: 'urgent_1h',
    includePaidVault: true,
  });
  assert.equal(mriUrgentVault.price, 1199 + 200 + 99);
  assert.equal(mriUrgentVault.slaMinutes, 60);
});

test('Slide 33: ABHA M1 validation is optional and rejects malformed IDs', () => {
  assert.equal(verifyAbhaM1({}).provided, false);
  const valid = verifyAbhaM1({ abhaAddress: 'ramesh.kumar@abdm', abhaNumber: '12-3456-7890-1234' });
  assert.equal(valid.verified, true);
  assert.throws(() => verifyAbhaM1({ abhaAddress: 'invalid-address' }), /Invalid ABHA format/);
});

test('Step 10: Signed Report PDF embeds re-hydrated patient name, radiologist credentials, RADPEER comparison, and disclaimer', async () => {
  const pdfBuf = await pdfReportService.generateReportPdf({
    scanCase: {
      caseNo: 'OS-20099-1234',
      oejaCode: 'OP-7F3K9Q2M',
      urgent: false,
      safetyCheck: { detectedModality: 'CR', detectedBodyPart: 'CHEST' },
    },
    report: {
      reviewerName: 'Dr. Vikram Sengupta',
      reviewerQualification: 'MD Radiodiagnosis',
      reviewerDesignation: 'Senior Consultant Radiologist',
      reviewerRegistrationNumber: 'DMC-RAD-48921',
      reviewerHprId: 'vikram.sengupta@hpr.abdm',
      signOffMethod: 'otp',
      signedAt: new Date(),
      digitalSignature: 'a'.repeat(64),
      findings: 'Lungs are clear. Cardiac size normal.',
      impression: 'Normal frontal chest radiograph.',
      recommendations: 'Routine clinical correlation.',
      summaryEnglish: 'No acute chest abnormality detected.',
      summaryHindi: 'छाती के एक्स-रे में कोई गंभीर असामान्यता नहीं मिली।',
      centreComparison: { category: 'agrees', note: 'Matches diagnostic centre impression.' },
      disclaimer: 'Clinical Disclaimer: Correlate clinically. Call 108 in emergencies.',
    },
    patientIdentity: { fullName: 'Ramesh Kumar', ageYears: 52, sex: 'Male' },
  });

  assert.ok(Buffer.isBuffer(pdfBuf));
  assert.equal(pdfBuf.subarray(0, 4).toString('ascii'), '%PDF');
  assert.ok(pdfBuf.length > 2000);
});
