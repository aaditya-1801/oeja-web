/**
 * test-oejascan-logic.mjs
 * Fast, non-blocking verification test suite validating all core engines
 * of the OejaScan Platform (Detector, Storage, Router, Preparer, Dispatcher, Delivery).
 */

import fs from 'fs';
import path from 'path';
import storageService from '../services/storage.service.js';
import detectorService from '../services/detector.service.js';
import dispatcherService from '../services/dispatcher.service.js';
import mockAiService from '../services/mockAi.service.js';
import preparerService from '../services/preparer.service.js';

let passedTests = 0;
let totalTests = 0;

function assert(condition, message) {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`  ✓ PASS: ${message}`);
  } else {
    console.error(`  ✗ FAIL: ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  }
}

async function runTestSuite() {
  console.log('\n============================================================');
  console.log('       OEJASCAN PLATFORM CORE LOGIC & PIPELINE TESTS         ');
  console.log('============================================================\n');

  // --------------------------------------------------------------------------
  // TEST 1: STORAGE ADAPTER & SIGNED URLS
  // --------------------------------------------------------------------------
  console.log('--- 1. Storage Adapter & Signed URL Verification ---');
  const sampleBuf = Buffer.from('Test Medical Scan Data Buffer Content');
  const testKey = `test/sample-${Date.now()}.dcm`;

  await storageService.saveFile(storageService.buckets.UPLOADS, testKey, sampleBuf);
  assert(await storageService.exists(storageService.buckets.UPLOADS, testKey), 'File saved and exists in oeja-uploads quarantine');

  const readBack = await storageService.readFile(storageService.buckets.UPLOADS, testKey);
  assert(readBack.toString() === sampleBuf.toString(), 'Read back file matches written content byte-for-byte');

  const hash = storageService.computeHash(sampleBuf);
  assert(typeof hash === 'string' && hash.length === 64, 'SHA-256 hash computed correctly (64 hex characters)');

  // Test Signed URL (5-minute TTL)
  const signedUrl = storageService.generateSignedUrl(storageService.buckets.UPLOADS, testKey, 5, 'client');
  assert(signedUrl.startsWith('/api/scan/storage/file/'), 'Signed URL route correctly formed');

  const token = signedUrl.replace('/api/scan/storage/file/', '');
  const verified = storageService.verifySignedToken(token);
  assert(verified.valid === true, 'Signed token verified successfully');
  assert(verified.fileKey === testKey, 'Signed token encodes correct fileKey');

  // Test Tampered Token Rejection
  const badToken = token.slice(0, -4) + 'abcd';
  const badVerified = storageService.verifySignedToken(badToken);
  assert(badVerified.valid === false, 'Tampered token correctly rejected');

  await storageService.deleteFile(storageService.buckets.UPLOADS, testKey);

  // --------------------------------------------------------------------------
  // TEST 2: CONTENT-BASED DETECTOR (MAGIC BYTES & HEADERS)
  // --------------------------------------------------------------------------
  console.log('\n--- 2. Content-Based Detector Engine ---');

  // 2A: DICOM Detection
  const dicomBuf = Buffer.alloc(1024);
  dicomBuf.write('DICM', 128, 'ascii');
  dicomBuf.write('MODALITY=CR BODYPART=CHEST SERIES=Chest PA PATIENT_SEX=F', 140, 'ascii');
  const dicomDet = detectorService.detect(dicomBuf, 'chest_scan.raw');
  assert(dicomDet.detectedType === 'dicom', 'DICM magic bytes at offset 128 correctly identified as DICOM');
  assert(dicomDet.facts.modality === 'CR', 'Modality CR correctly parsed');
  assert(dicomDet.facts.bodyPart === 'CHEST', 'BodyPart CHEST correctly parsed');
  assert(dicomDet.facts.sex === 'F', 'Patient sex F correctly extracted');

  // 2B: Brain MRI Detection
  const mriBuf = Buffer.alloc(1024);
  mriBuf.write('DICM', 128, 'ascii');
  mriBuf.write('MODALITY=MR BRAIN T2 FLAIR', 140, 'ascii');
  const mriDet = detectorService.detect(mriBuf, 'unknown_scan.bin');
  assert(mriDet.facts.modality === 'MR', 'Modality MR correctly parsed');
  assert(mriDet.facts.bodyPart === 'BRAIN', 'BodyPart BRAIN correctly parsed');
  assert(mriDet.facts.series.length === 2, 'T2 and FLAIR series correctly extracted from buffer');

  // 2C: JPEG Detection
  const jpegBuf = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
  const jpegDet = detectorService.detect(jpegBuf, 'photo.dat');
  assert(jpegDet.detectedType === 'image', 'JPEG magic bytes (FF D8 FF) detected as image');

  // 2D: PNG Detection
  const pngBuf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const pngDet = detectorService.detect(pngBuf, 'image_file');
  assert(pngDet.detectedType === 'image', 'PNG magic bytes detected as image');

  // 2E: PDF Detection
  const pdfBuf = Buffer.from('%PDF-1.7\nSample content');
  const pdfDet = detectorService.detect(pdfBuf, 'document');
  assert(pdfDet.detectedType === 'pdf', 'PDF header (%PDF-) detected as pdf');

  // 2F: Security Check — Forbidden Executable (DOS MZ / ELF) Rejection
  const exeBuf = Buffer.from([0x4d, 0x5a, 0x90, 0x00]); // MZ header
  const exeDet = detectorService.detect(exeBuf, 'innocent_scan.dcm');
  assert(exeDet.isForbidden === true, 'Forbidden DOS executable rejected even with .dcm extension');
  assert(exeDet.detectedType === 'rejected', 'Executable marked as rejected');

  // --------------------------------------------------------------------------
  // TEST 3: QUALITY CONTROL & DE-IDENTIFICATION
  // --------------------------------------------------------------------------
  console.log('\n--- 3. De-identification & QC Processor ---');
  const dicomWithPii = Buffer.alloc(1024);
  dicomWithPii.write('DICM', 128, 'ascii');
  dicomWithPii.write('DOE^JOHN PATIENTID 19800101', 200, 'ascii');

  const deidentified = preparerService.deidentifyDicom(dicomWithPii);
  const deidentifiedStr = deidentified.toString('latin1');
  assert(!deidentifiedStr.includes('DOE^JOHN'), 'Patient Name DOE^JOHN successfully stripped');
  assert(!deidentifiedStr.includes('PATIENTID'), 'PatientID successfully stripped');

  const qcPass = preparerService.runQC(dicomWithPii, 'dicom');
  assert(qcPass.passed === true, 'Diagnostic-size DICOM passes QC check');
  assert(qcPass.score > 0.9, 'QC score meets diagnostic threshold (> 0.9)');

  const tinyBuffer = Buffer.from('too small');
  const qcFail = preparerService.runQC(tinyBuffer, 'dicom');
  assert(qcFail.passed === false, 'Sub-threshold truncated file fails QC check');

  // --------------------------------------------------------------------------
  // TEST 4: UNIFIED AI CONTRACT & SCHEMA VALIDATOR
  // --------------------------------------------------------------------------
  console.log('\n--- 4. Unified AI Contract & Schema Validator ---');

  // Valid output
  const validOutput = {
    modelName: 'Oeja-Chest-CXR',
    modelVersion: '2.4.1',
    findings: [
      { label: 'Consolidation', score: 0.88, region: 'Right lower zone' },
      { label: 'Pleural Space', score: 0.12, region: 'Costophrenic angles' },
    ],
    artifacts: [{ type: 'heatmap', key: 'heatmap.png' }],
    lowConfidence: false,
  };
  const valCheck1 = dispatcherService.validateAiOutput(validOutput);
  assert(valCheck1.valid === true, 'Valid contract response passes schema check');

  // Invalid output (missing findings)
  const invalidOutput = {
    modelName: 'Oeja-CXR',
    modelVersion: '1.0',
  };
  const valCheck2 = dispatcherService.validateAiOutput(invalidOutput);
  assert(valCheck2.valid === false, 'Missing findings correctly rejected by schema guard');

  // Invalid output (bad finding score)
  const badFindingOutput = {
    modelName: 'Oeja-CXR',
    modelVersion: '1.0',
    findings: [{ label: 'Normal', score: 'not-a-number' }],
  };
  const valCheck3 = dispatcherService.validateAiOutput(badFindingOutput);
  assert(valCheck3.valid === false, 'Non-numeric score rejected by schema guard');

  // --------------------------------------------------------------------------
  // TEST 5: BUILT-IN MOCK AI ENGINES
  // --------------------------------------------------------------------------
  console.log('\n--- 5. Built-in Mock AI Engines (Chest X-Ray & Brain MRI) ---');
  const mockPayload = {
    runId: 'test-run-123',
    caseNo: 'OS-20431',
    dataType: 'dicom',
    modality: 'CR',
    bodyPart: 'CHEST',
    meta: { ageBand: '40-49', sex: 'F' },
  };

  const cxrAiRes = mockAiService.mockChestXray(mockPayload);
  assert(cxrAiRes.modelName === 'Oeja-Chest-CXR', 'Chest X-Ray mock generates Oeja-Chest-CXR model response');
  assert(cxrAiRes.findings.length >= 3, 'Returns comprehensive clinical findings array');
  assert(cxrAiRes.artifacts.length > 0, 'Includes heatmap visual artifact');

  const mriAiRes = mockAiService.mockBrainMri({ ...mockPayload, modality: 'MR', bodyPart: 'BRAIN' });
  assert(mriAiRes.modelName === 'Oeja-Neuro-MR', 'Brain MRI mock generates Oeja-Neuro-MR model response');
  assert(mriAiRes.findings.some((f) => f.label.includes('White Matter')), 'Includes white matter findings');

  console.log('\n============================================================');
  console.log(`  ALL ${totalTests} CORE PLATFORM LOGIC TESTS PASSED! (${passedTests}/${totalTests})`);
  console.log('============================================================\n');
}

runTestSuite()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Logic Test Suite Failed:', err);
    process.exit(1);
  });
