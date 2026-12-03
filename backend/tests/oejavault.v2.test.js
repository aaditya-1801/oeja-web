import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import {
  computeFileSha256,
  maskPhone,
  verifyMagicBytes,
} from '../utils/vaultFileSecurity.js';
import { LocalVaultStorageAdapter } from '../adapters/storage/localVaultStorageAdapter.js';
import {
  extractTextFromPdfBuffer,
  parseLabValuesFromText,
} from '../services/vaultOcr.service.js';
import { computeSubscriptionState } from '../services/vaultPlan.service.js';
import {
  decryptAbdmPayload,
  encryptAbdmPayload,
  generateAbdmKeyMaterial,
} from '../services/abdm/abdmCrypto.service.js';
import {
  buildFhirBundleForVaultRecord,
  parseIncomingAbdmFhirBundle,
  renderSummaryPdfBuffer,
} from '../services/abdm/abdmFhir.service.js';
import { canUserViewPatientVault } from '../services/patientFamilyAccess.service.js';

test('verifyMagicBytes accepts valid PDF/JPEG/PNG and rejects spoofed buffers', () => {
  const pdfBuf = Buffer.from('%PDF-1.4\nhello world');
  const jpgBuf = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  const pngBuf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
  const htmlSpoof = Buffer.from('<script>alert(1)</script>');

  assert.equal(verifyMagicBytes(pdfBuf, 'application/pdf').valid, true);
  assert.equal(verifyMagicBytes(jpgBuf, 'image/jpeg').valid, true);
  assert.equal(verifyMagicBytes(pngBuf, 'image/png').valid, true);
  assert.equal(verifyMagicBytes(htmlSpoof, 'application/pdf').valid, false);
  assert.equal(verifyMagicBytes(pdfBuf, 'image/png').valid, false);
  assert.equal(computeFileSha256(pdfBuf).length, 64);
  assert.equal(maskPhone('+919876543210'), '********3210');
});

test('LocalVaultStorageAdapter stores, verifies 5-min signed tokens, reads, and deletes', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'oeja-vault-test-'));
  const adapter = new LocalVaultStorageAdapter(tmpDir);
  const key = 'patients/test-patient/upload/sample.pdf';
  const payload = Buffer.from('%PDF-1.4\nTest Vault Content');

  try {
    await adapter.putObject(key, payload, 'application/pdf');
    const head = await adapter.headObject(key);
    assert.equal(head.exists, true);
    assert.equal(head.contentType, 'application/pdf');
    assert.equal(head.contentLength, payload.length);

    const signedUrl = await adapter.getUrl(key, 300, { filename: 'report.pdf' });
    assert.match(signedUrl, /\/api\/vault\/local-object\//);
    const token = decodeURIComponent(signedUrl.split('/local-object/')[1]);
    const verified = adapter.verifySignedToken(token, 'vault-local-get');
    assert.equal(verified.key, key);

    const fetched = await adapter.getObjectBuffer(key);
    assert.equal(fetched.buffer.toString('utf8'), payload.toString('utf8'));

    await adapter.deleteObject(key);
    assert.equal(await adapter.headObject(key), null);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('Local Lab OCR extracts Indian lab biomarkers and flags abnormal values from PDF', async () => {
  const pdfBuffer = await renderSummaryPdfBuffer({
    title: 'Diagnostic Lab Panel',
    subtitle: 'Local OCR Test',
    lines: [
      'Hemoglobin: 10.8 g/dL',
      'HbA1c: 6.8 %',
      'Fasting Blood Sugar (FBS): 118 mg/dL',
      'Total Cholesterol: 185 mg/dL',
      'TSH: 3.1 uIU/mL',
      'Serum Creatinine: 0.95 mg/dL',
    ],
  });

  const extractedText = extractTextFromPdfBuffer(pdfBuffer);
  assert.ok(extractedText.includes('Hemoglobin'));
  const parsed = parseLabValuesFromText(extractedText);

  assert.ok(parsed.values.length >= 6);
  const byKey = Object.fromEntries(parsed.values.map((v) => [v.key, v]));
  assert.equal(byKey.hemoglobin.numericValue, 10.8);
  assert.equal(byKey.hemoglobin.flag, 'low');
  assert.equal(byKey.hba1c.numericValue, 6.8);
  assert.equal(byKey.hba1c.flag, 'high');
  assert.equal(byKey.total_cholesterol.flag, 'normal');
  assert.equal(byKey.tsh.flag, 'normal');
});

test('Family plan subscription state enforces active, 60-day grace read-only, and expired states', () => {
  const now = new Date('2026-12-04T00:00:00Z');
  const dayMs = 24 * 60 * 60 * 1000;

  const activeState = computeSubscriptionState(
    {
      planCode: 'family_199',
      status: 'active',
      currentPeriodEnd: new Date(now.getTime() + 15 * dayMs),
      graceEndsAt: new Date(now.getTime() + 75 * dayMs),
    },
    now
  );
  assert.equal(activeState.status, 'active');
  assert.equal(activeState.canWrite, true);
  assert.equal(activeState.canRead, true);

  const graceState = computeSubscriptionState(
    {
      planCode: 'family_499',
      status: 'active',
      currentPeriodEnd: new Date(now.getTime() - 10 * dayMs),
      graceEndsAt: new Date(now.getTime() + 50 * dayMs),
    },
    now
  );
  assert.equal(graceState.status, 'grace');
  assert.equal(graceState.canWrite, false);
  assert.equal(graceState.canRead, true);
  assert.equal(graceState.graceDaysRemaining, 50);

  const expiredState = computeSubscriptionState(
    {
      planCode: 'family_199',
      status: 'grace',
      currentPeriodEnd: new Date(now.getTime() - 70 * dayMs),
      graceEndsAt: new Date(now.getTime() - 10 * dayMs),
    },
    now
  );
  assert.equal(expiredState.status, 'expired');
  assert.equal(expiredState.canWrite, false);
  assert.equal(expiredState.canRead, false);
});

test('ABDM Fidelius crypto round-trips encrypted FHIR bundle and rejects tampered ciphertext', () => {
  const receiverKeys = generateAbdmKeyMaterial();
  const sampleBundle = {
    resourceType: 'Bundle',
    id: 'test-bundle-1',
    entry: [{ resource: { resourceType: 'DiagnosticReport', conclusion: 'Normal study' } }],
  };

  const encrypted = encryptAbdmPayload({
    payload: sampleBundle,
    receiverPublicKeyBase64: receiverKeys.publicKeyBase64,
    receiverNonceBase64: receiverKeys.nonceBase64,
  });

  const decrypted = decryptAbdmPayload({
    encryptedData: encrypted.encryptedData,
    senderPublicKeyBase64: encrypted.keyMaterial.dhPublicKey.keyValue,
    senderNonceBase64: encrypted.keyMaterial.nonce,
    receiverPrivateKeyBase64: receiverKeys.privateKeyBase64,
    receiverNonceBase64: receiverKeys.nonceBase64,
  });

  assert.deepEqual(decrypted, sampleBundle);

  // Flip a byte in ciphertext and ensure AES-GCM rejects tampering
  const tampered = Buffer.from(encrypted.encryptedData, 'base64');
  tampered[0] ^= 0xff;
  assert.throws(() =>
    decryptAbdmPayload({
      encryptedData: tampered.toString('base64'),
      senderPublicKeyBase64: encrypted.keyMaterial.dhPublicKey.keyValue,
      senderNonceBase64: encrypted.keyMaterial.nonce,
      receiverPrivateKeyBase64: receiverKeys.privateKeyBase64,
      receiverNonceBase64: receiverKeys.nonceBase64,
    })
  );
});

test('ABDM FHIR builder maps Scan, Care, and Upload/Partner records accurately and parses M3 bundles', async () => {
  const patient = { _id: 'p1', abhaAddress: 'rahul@sbx', abhaNumber: '91-1234-5678-9012' };

  const scanFhir = buildFhirBundleForVaultRecord({
    record: { _id: 'r1', source: 'scan', type: 'Report', title: 'MRI Brain', diagnosis: 'Normal' },
    patient,
    patientName: 'Rahul Sharma',
  });
  assert.equal(scanFhir.hiType, 'DiagnosticReport');
  assert.equal(scanFhir.fhirResourceType, 'DiagnosticReport');

  const careRx = buildFhirBundleForVaultRecord({
    record: { _id: 'r2', source: 'care', type: 'Prescription', title: 'Rx Fever' },
    patient,
  });
  assert.equal(careRx.hiType, 'Prescription');

  const careConsult = buildFhirBundleForVaultRecord({
    record: { _id: 'r3', source: 'care', type: 'Report', title: 'Consult Note' },
    patient,
    hiTypeOverride: 'OPConsultation',
  });
  assert.equal(careConsult.hiType, 'OPConsultation');

  const partnerFhir = buildFhirBundleForVaultRecord({
    record: { _id: 'r4', source: 'partner', type: 'Lab', title: 'CBC Report' },
    patient,
  });
  assert.equal(partnerFhir.hiType, 'HealthDocumentRecord');

  const parsedIncoming = await parseIncomingAbdmFhirBundle({
    bundle: scanFhir.bundle,
    sourceHipName: 'Apollo Diagnostics',
  });
  assert.equal(parsedIncoming.mimeType, 'application/pdf');
  assert.equal(verifyMagicBytes(parsedIncoming.buffer, 'application/pdf').valid, true);
});

test('Family canView permission grants read access only when explicitly enabled', async () => {
  const query = (val) => ({ select() { return this; }, async lean() { return val; } });
  const allowed = await canUserViewPatientVault({
    userId: 'fam-user',
    targetPatientId: 'parent-patient',
    patientModel: { findOne: () => query({ _id: 'fam-patient' }) },
    accessModel: { find: (f) => query(f.canView ? [{ patient: 'parent-patient' }] : []) },
  });
  const denied = await canUserViewPatientVault({
    userId: 'fam-user',
    targetPatientId: 'stranger-patient',
    patientModel: { findOne: () => query({ _id: 'fam-patient' }) },
    accessModel: { find: () => query([{ patient: 'parent-patient' }]) },
  });
  assert.equal(allowed, true);
  assert.equal(denied, false);
});
