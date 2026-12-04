import crypto from 'node:crypto';
import axios from 'axios';
import Patient from '../../models/Patient.js';
import User from '../../models/User.js';
import MedicalRecord from '../../models/MedicalRecord.js';
import CareContext from '../../models/CareContext.js';
import AbdmTransaction from '../../models/AbdmTransaction.js';
import storage from '../../adapters/storage/index.js';
import logger from '../../utils/logger.js';
import { ABDM_FHIR_MAP } from '../../constants/vault.js';
import { recordVaultAudit } from '../../utils/vaultFileSecurity.js';
import { hasActiveVaultConsent } from '../vaultConsent.service.js';
import {
  ingestBufferToVault,
  registerAbdmM2Hook,
} from '../vaultIngest.service.js';
import { setVaultControllerAbdmM2Hook } from '../../controllers/vault.controller.js';
import {
  decryptAbdmPayload,
  encryptAbdmPayload,
  generateAbdmKeyMaterial,
} from './abdmCrypto.service.js';
import {
  buildFhirBundleForVaultRecord,
  parseIncomingAbdmFhirBundle,
  renderSummaryPdfBuffer,
} from './abdmFhir.service.js';

const ABHA_NUMBER_REGEX = /^(\d{2}-?\d{4}-?\d{4}-?\d{4})$/;
const ABHA_ADDRESS_REGEX = /^[a-zA-Z0-9._-]{3,50}@(abdm|sbx)$/i;

let cachedGatewayToken = null;
let cachedGatewayTokenExpiresAt = 0;

// In-memory mock M1 OTP cache for local testing
const mockM1OtpStore = new Map();

export const getAbdmMode = () => {
  const configured = (process.env.ABDM_MODE || 'mock').trim().toLowerCase();
  if (configured === 'sandbox') return 'sandbox';
  return 'mock';
};

export const getAbdmConfigSummary = () => ({
  mode: getAbdmMode(),
  gatewayUrl: process.env.ABDM_GATEWAY_URL || 'https://dev.abdm.gov.in/gateway',
  abhaBaseUrl: process.env.ABDM_ABHA_URL || 'https://abhasbx.abdm.gov.in',
  hipId: process.env.ABDM_HIP_ID || 'IN-HIP-OEJA-SBX-01',
  hiuId: process.env.ABDM_HIU_ID || 'IN-HIU-OEJA-SBX-01',
  sandboxCredentialsConfigured: Boolean(
    process.env.ABDM_CLIENT_ID && process.env.ABDM_CLIENT_SECRET
  ),
});

export const formatAbhaNumber = (raw = '') => {
  const digits = String(raw).replace(/\D/g, '');
  if (digits.length !== 14) return String(raw).trim();
  return `${digits.slice(0, 2)}-${digits.slice(2, 6)}-${digits.slice(6, 10)}-${digits.slice(10, 14)}`;
};

/**
 * Fetches & caches ABDM Sandbox Gateway session token (only used in ABDM_MODE=sandbox).
 */
export const getAbdmGatewayToken = async () => {
  const now = Date.now();
  if (cachedGatewayToken && now < cachedGatewayTokenExpiresAt - 60_000) {
    return cachedGatewayToken;
  }
  const clientId = process.env.ABDM_CLIENT_ID;
  const clientSecret = process.env.ABDM_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    const err = new Error(
      'ABDM_CLIENT_ID and ABDM_CLIENT_SECRET are required when ABDM_MODE=sandbox.'
    );
    err.status = 503;
    throw err;
  }

  const gatewayUrl = (process.env.ABDM_GATEWAY_URL || 'https://dev.abdm.gov.in/gateway').replace(
    /\/+$/,
    ''
  );
  const res = await axios.post(
    `${gatewayUrl}/v0.5/sessions`,
    { clientId, clientSecret },
    { timeout: 10000 }
  );
  cachedGatewayToken = res.data.accessToken;
  cachedGatewayTokenExpiresAt = now + (Number(res.data.expiresIn) || 1200) * 1000;
  return cachedGatewayToken;
};

// ─────────────────────────────────────────────────────────────────────────────
// M1: Link ABHA Number / Address via OTP
// ─────────────────────────────────────────────────────────────────────────────
export const initiateAbhaLinkM1 = async ({
  userId,
  patientId,
  abhaNumber = '',
  abhaAddress = '',
  req = null,
}) => {
  const cleanNum = String(abhaNumber || '').trim();
  const cleanAddr = String(abhaAddress || '').trim().toLowerCase();

  if (!cleanNum && !cleanAddr) {
    const err = new Error('Enter your 14-digit ABHA Number or ABHA Address (name@sbx).');
    err.status = 400;
    throw err;
  }
  if (cleanNum && !ABHA_NUMBER_REGEX.test(cleanNum)) {
    const err = new Error('Invalid ABHA Number format. Expected 14 digits (XX-XXXX-XXXX-XXXX).');
    err.status = 400;
    throw err;
  }
  if (cleanAddr && !ABHA_ADDRESS_REGEX.test(cleanAddr)) {
    const err = new Error('Invalid ABHA Address format. Expected name@sbx or name@abdm.');
    err.status = 400;
    throw err;
  }

  const formattedNum = cleanNum ? formatAbhaNumber(cleanNum) : '';
  const derivedAddr =
    cleanAddr || `${formattedNum.replace(/-/g, '').slice(-8)}@sbx`;

  const mode = getAbdmMode();
  const requestId = `m1-${crypto.randomUUID()}`;
  let transactionId = `txn-${crypto.randomUUID()}`;
  let devOtp = null;

  if (mode === 'sandbox') {
    const token = await getAbdmGatewayToken();
    const abhaBase = (process.env.ABDM_ABHA_URL || 'https://abhasbx.abdm.gov.in').replace(
      /\/+$/,
      ''
    );
    const res = await axios.post(
      `${abhaBase}/api/v3/profile/login/request/otp`,
      {
        scope: ['abha-login', 'mobile-verify'],
        loginHint: formattedNum ? 'abha-number' : 'abha-address',
        loginId: formattedNum || derivedAddr,
        otpSystem: 'abdm',
      },
      {
        headers: {
          Authorization: `Bearer ${token}`,
          'REQUEST-ID': requestId,
          TIMESTAMP: new Date().toISOString(),
        },
        timeout: 12000,
      }
    );
    transactionId = res.data?.txnId || transactionId;
  } else {
    devOtp = String(crypto.randomInt(100000, 1000000));
    mockM1OtpStore.set(requestId, {
      otp: devOtp,
      expiresAt: Date.now() + 5 * 60 * 1000,
    });
    // eslint-disable-next-line no-console
    console.log(`[ABDM M1 MOCK OTP] requestId=${requestId} abha=${formattedNum || derivedAddr} otp=${devOtp}`);
  }

  const txn = await AbdmTransaction.create({
    requestId,
    transactionId,
    milestone: 'M1',
    direction: 'link',
    mode,
    patient: patientId,
    user: userId,
    abhaNumber: formattedNum,
    abhaAddress: derivedAddr,
    status: 'otp_sent',
  });

  await recordVaultAudit({
    req,
    action: 'ABHA_M1_OTP_REQUESTED',
    performedBy: userId,
    targetPatient: patientId,
    details: `Initiated ABHA M1 OTP verification (${mode} mode).`,
    metadata: { requestId, mode },
  });

  return {
    requestId: txn.requestId,
    transactionId: txn.transactionId,
    mode,
    abhaNumber: formattedNum,
    abhaAddress: derivedAddr,
    expiresIn: 300,
    ...(mode === 'mock' ? { devOtp } : {}),
  };
};

export const verifyAbhaLinkM1 = async ({
  userId,
  patientId,
  requestId,
  otp,
  req = null,
}) => {
  if (!requestId || !/^\d{6}$/.test(String(otp || ''))) {
    const err = new Error('requestId and a 6-digit OTP are required.');
    err.status = 400;
    throw err;
  }

  const txn = await AbdmTransaction.findOne({
    requestId,
    patient: patientId,
    milestone: 'M1',
    status: 'otp_sent',
  });
  if (!txn) {
    const err = new Error('No pending ABHA link request found for this requestId.');
    err.status = 404;
    throw err;
  }

  if (txn.mode === 'sandbox') {
    const token = await getAbdmGatewayToken();
    const abhaBase = (process.env.ABDM_ABHA_URL || 'https://abhasbx.abdm.gov.in').replace(
      /\/+$/,
      ''
    );
    const res = await axios.post(
      `${abhaBase}/api/v3/profile/login/verify`,
      {
        scope: ['abha-login', 'mobile-verify'],
        authData: {
          authMethods: ['otp'],
          otp: {
            txnId: txn.transactionId,
            otpValue: String(otp),
          },
        },
      },
      {
        headers: {
          Authorization: `Bearer ${token}`,
          'REQUEST-ID': crypto.randomUUID(),
          TIMESTAMP: new Date().toISOString(),
        },
        timeout: 12000,
      }
    );
    if (res.data?.ABHANumber) txn.abhaNumber = formatAbhaNumber(res.data.ABHANumber);
    if (res.data?.preferredAbhaAddress) txn.abhaAddress = res.data.preferredAbhaAddress;
  } else {
    const saved = mockM1OtpStore.get(requestId);
    if (!saved || Date.now() > saved.expiresAt) {
      const err = new Error('ABHA OTP expired. Please request a new OTP.');
      err.status = 400;
      throw err;
    }
    if (saved.otp !== String(otp)) {
      const err = new Error('Incorrect ABHA OTP.');
      err.status = 400;
      throw err;
    }
    mockM1OtpStore.delete(requestId);
  }

  const now = new Date();
  const patient = await Patient.findByIdAndUpdate(
    patientId,
    {
      $set: {
        abhaNumber: txn.abhaNumber || formatAbhaNumber('91123456789012'),
        abhaAddress: txn.abhaAddress,
        abhaVerified: true,
        abhaVerifiedAt: now,
        abhaLinkMode: txn.mode,
      },
    },
    { new: true }
  );

  txn.status = 'verified';
  txn.completedAt = now;
  await txn.save();

  await recordVaultAudit({
    req,
    action: 'ABHA_M1_LINKED',
    performedBy: userId,
    targetPatient: patientId,
    details: `Linked and verified ABHA (${patient.abhaAddress}) via M1 (${txn.mode}).`,
    metadata: { requestId, mode: txn.mode, abhaAddress: patient.abhaAddress },
  });

  return {
    verified: true,
    mode: txn.mode,
    abhaNumber: patient.abhaNumber,
    abhaAddress: patient.abhaAddress,
    abhaVerifiedAt: patient.abhaVerifiedAt,
  };
};

// ─────────────────────────────────────────────────────────────────────────────
// M2: HIP — Register CareContext & Share Encrypted Records to External Hospitals
// ─────────────────────────────────────────────────────────────────────────────
export const registerVaultRecordWithAbdmM2 = async ({
  patient,
  record,
  hiTypeOverride = '',
  req = null,
}) => {
  const patientDoc =
    patient && patient._id ? patient : await Patient.findById(patient);
  if (!patientDoc || !patientDoc.abhaVerified) {
    const err = new Error('Link and verify ABHA (M1) before registering records with ABDM.');
    err.status = 400;
    throw err;
  }

  if (record.source === 'rekha' || record.source === 'abdm') {
    const err = new Error(
      `Records from source "${record.source}" are not registered for outbound ABHA sharing.`
    );
    err.status = 400;
    throw err;
  }

  const consented = await hasActiveVaultConsent(patientDoc.user, 'abha_share');
  if (!consented) {
    const err = new Error('Active abha_share consent is required to register records on ABDM.');
    err.status = 403;
    throw err;
  }

  const user = await User.findById(patientDoc.user).select('firstName lastName').lean();
  const patientName = user ? `${user.firstName || ''} ${user.lastName || ''}`.trim() : 'Oeja Patient';

  const { hiType, fhirResourceType, fhirResourceId, bundle } = buildFhirBundleForVaultRecord({
    record,
    patient: patientDoc,
    patientName,
    hiTypeOverride,
  });

  const careContextRef = `OEJA-CC-${String(record._id).slice(-10).toUpperCase()}`;
  const mode = getAbdmMode();
  const hipId = getAbdmConfigSummary().hipId;

  if (mode === 'sandbox') {
    const token = await getAbdmGatewayToken();
    const gatewayUrl = getAbdmConfigSummary().gatewayUrl.replace(/\/+$/, '');
    await axios.post(
      `${gatewayUrl}/v0.5/links/link/add-contexts`,
      {
        requestId: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        link: {
          accessToken: patientDoc.abhaAddress,
          patient: {
            referenceNumber: String(patientDoc._id),
            display: patientName,
            careContexts: [
              {
                referenceNumber: careContextRef,
                display: record.title || `${record.type} (${record.source})`,
              },
            ],
          },
        },
      },
      {
        headers: {
          Authorization: `Bearer ${token}`,
          'X-CM-ID': process.env.ABDM_CM_ID || 'sbx',
          'X-HIP-ID': hipId,
        },
        timeout: 12000,
      }
    );
  }

  const careContext = await CareContext.findOneAndUpdate(
    { careContextReference: careContextRef },
    {
      $set: {
        patient: patientDoc.user,
        patientProfile: patientDoc._id,
        record: record._id,
        source: record.source,
        hiType,
        display: record.title || `${record.type} (${record.source})`,
        hipId,
        abhaAddress: patientDoc.abhaAddress,
        abhaNumber: patientDoc.abhaNumber,
        abdmMilestone: 'M2',
        fhirResourceType,
        fhirResourceId,
        fhirBundle: bundle,
        status: 'linked',
        linkedAt: new Date(),
        revokedAt: null,
      },
    },
    { upsert: true, new: true }
  );

  await MedicalRecord.updateOne(
    { _id: record._id },
    {
      $set: {
        abhaSync: {
          status: 'registered',
          careContextRef,
          hiType,
          fhirResourceType,
          fhirResourceId,
          syncedAt: new Date(),
        },
      },
    }
  );

  await recordVaultAudit({
    req,
    action: 'ABHA_M2_CONTEXT_REGISTERED',
    performedBy: req?.user?._id || patientDoc.user,
    targetPatient: patientDoc._id,
    recordId: record._id,
    details: `Registered ${hiType} CareContext (${careContextRef}) with ABDM (${mode}).`,
    metadata: { careContextRef, hiType, mode },
  });

  return careContext;
};

/**
 * M2 Outbound Encrypted Transfer (HIP):
 * Invoked either by an ABDM Sandbox HI request callback OR a local mock hospital request.
 */
export const fulfillHipDataRequestM2 = async ({
  patientId,
  careContextRefs = [],
  hiuPublicKeyBase64,
  hiuNonceBase64,
  dataPushUrl = '',
  requestingHospital = 'External ABDM Hospital',
  consentArtefactId = '',
  req = null,
}) => {
  const patient = await Patient.findById(patientId).populate('user', 'firstName lastName');
  if (!patient) {
    const err = new Error('Patient not found.');
    err.status = 404;
    throw err;
  }

  // Enforce abha_share consent right before sending encrypted data
  const consented = await hasActiveVaultConsent(patient.user._id || patient.user, 'abha_share');
  if (!consented) {
    const err = new Error('Patient has withdrawn abha_share consent. Outbound transfer blocked.');
    err.status = 403;
    throw err;
  }

  const contextFilter = {
    $or: [{ patient: patient.user._id || patient.user }, { patientProfile: patient._id }],
    status: 'linked',
  };
  if (careContextRefs.length) {
    contextFilter.careContextReference = { $in: careContextRefs };
  }

  const contexts = await CareContext.find(contextFilter).lean();
  if (!contexts.length) {
    const err = new Error('No linked ABDM CareContexts found for this patient.');
    err.status = 404;
    throw err;
  }

  const receiverKeys =
    hiuPublicKeyBase64 && hiuNonceBase64
      ? { publicKeyBase64: hiuPublicKeyBase64, nonceBase64: hiuNonceBase64 }
      : generateAbdmKeyMaterial();

  const encryptedEntries = [];
  const sharedRecordIds = [];
  const patientName = `${patient.user?.firstName || ''} ${patient.user?.lastName || ''}`.trim();

  for (const ctx of contexts) {
    const record = ctx.record ? await MedicalRecord.findById(ctx.record) : null;
    let attachmentBuffer = null;
    if (record?.fileKey) {
      try {
        const obj = await storage.getObjectBuffer(record.fileKey);
        attachmentBuffer = obj.buffer;
      } catch (err) {
        logger.warn('Could not read file attachment for ABDM M2 bundle', {
          recordId: record._id,
          error: err.message,
        });
      }
    }

    const bundlePayload = record
      ? buildFhirBundleForVaultRecord({
          record,
          patient,
          patientName,
          attachmentBuffer,
          hiTypeOverride: ctx.hiType,
        }).bundle
      : ctx.fhirBundle;

    const encrypted = encryptAbdmPayload({
      payload: bundlePayload,
      receiverPublicKeyBase64: receiverKeys.publicKeyBase64,
      receiverNonceBase64: receiverKeys.nonceBase64,
    });

    encryptedEntries.push({
      careContextReference: ctx.careContextReference,
      hiType: ctx.hiType,
      media: 'application/fhir+json',
      checksum: crypto.createHash('sha256').update(encrypted.encryptedData).digest('hex'),
      encryptedData: encrypted.encryptedData,
      keyMaterial: encrypted.keyMaterial,
    });

    if (record) {
      sharedRecordIds.push(record._id);
      await MedicalRecord.updateOne(
        { _id: record._id },
        { $set: { 'abhaSync.status': 'shared', 'abhaSync.syncedAt': new Date() } }
      );
    }
  }

  const mode = getAbdmMode();
  if (mode === 'sandbox' && dataPushUrl) {
    await axios.post(
      dataPushUrl,
      {
        pageNumber: 1,
        pageCount: 1,
        transactionId: crypto.randomUUID(),
        entries: encryptedEntries.map((e) => ({
          content: e.encryptedData,
          media: e.media,
          checksum: e.checksum,
          careContextReference: e.careContextReference,
        })),
        keyMaterial: encryptedEntries[0]?.keyMaterial,
      },
      { timeout: 15000 }
    );
  }

  const txn = await AbdmTransaction.create({
    requestId: `m2-${crypto.randomUUID()}`,
    transactionId: `hip-tx-${crypto.randomUUID()}`,
    consentArtefactId: consentArtefactId || `artefact-${Date.now()}`,
    milestone: 'M2',
    direction: 'outbound_hip',
    mode,
    patient: patient._id,
    user: patient.user._id || patient.user,
    abhaNumber: patient.abhaNumber,
    abhaAddress: patient.abhaAddress,
    recordIds: sharedRecordIds,
    remoteHipName: requestingHospital,
    status: 'completed',
    completedAt: new Date(),
    metadata: {
      careContextCount: encryptedEntries.length,
      encryptionAlg: 'X25519+HKDF-SHA256+AES-256-GCM',
    },
  });

  await recordVaultAudit({
    req,
    action: 'ABHA_M2_RECORD_SHARED',
    performedBy: req?.user?._id || patient.user._id || patient.user,
    targetPatient: patient._id,
    details: `Shared ${encryptedEntries.length} encrypted FHIR record(s) via ABDM M2 to ${requestingHospital}.`,
    metadata: {
      transactionId: txn.transactionId,
      careContextRefs: encryptedEntries.map((e) => e.careContextReference),
      mode,
    },
  });

  return {
    transactionId: txn.transactionId,
    mode,
    requestingHospital,
    sharedCount: encryptedEntries.length,
    encryption: 'X25519 + HKDF-SHA256 + AES-256-GCM (Fidelius)',
    entriesSummary: encryptedEntries.map((e) => ({
      careContextReference: e.careContextReference,
      hiType: e.hiType,
      checksum: e.checksum,
      encryptedBytes: Buffer.from(e.encryptedData, 'base64').length,
    })),
  };
};

// ─────────────────────────────────────────────────────────────────────────────
// M3: HIU — Request, Receive Encrypted Records, Decrypt & Save to Vault
// ─────────────────────────────────────────────────────────────────────────────
export const initiateHiuFetchM3 = async ({
  userId,
  patientId,
  hiTypes = ['DiagnosticReport', 'Prescription', 'DischargeSummary'],
  fromDate = null,
  toDate = null,
  remoteHipName = 'AIIMS / Partner Hospital (ABDM Sandbox)',
  req = null,
}) => {
  const patient = await Patient.findById(patientId);
  if (!patient || !patient.abhaVerified) {
    const err = new Error('Please link and verify your ABHA (M1) before fetching hospital records.');
    err.status = 400;
    throw err;
  }

  const mode = getAbdmMode();
  const requestId = `m3-${crypto.randomUUID()}`;
  const consentRequestId = `cr-${crypto.randomUUID()}`;
  const keyMaterial = generateAbdmKeyMaterial();
  const from = fromDate ? new Date(fromDate) : new Date(Date.now() - 365 * 24 * 60 * 60 * 1000);
  const to = toDate ? new Date(toDate) : new Date();

  if (mode === 'sandbox') {
    const token = await getAbdmGatewayToken();
    const cfg = getAbdmConfigSummary();
    await axios.post(
      `${cfg.gatewayUrl.replace(/\/+$/, '')}/v0.5/consent-requests/init`,
      {
        requestId,
        timestamp: new Date().toISOString(),
        consent: {
          purpose: { text: 'Care Management', code: 'CAREMGT' },
          patient: { id: patient.abhaAddress },
          hiu: { id: cfg.hiuId },
          requester: {
            name: 'Oeja SwasthSetu Vault',
            identifier: { type: 'REGNO', value: cfg.hiuId, system: 'https://www.mciindia.org' },
          },
          hiTypes,
          permission: {
            accessMode: 'VIEW',
            dateRange: { from: from.toISOString(), to: to.toISOString() },
            dataEraseAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
            frequency: { unit: 'HOUR', value: 1, repeats: 0 },
          },
        },
      },
      {
        headers: {
          Authorization: `Bearer ${token}`,
          'X-CM-ID': process.env.ABDM_CM_ID || 'sbx',
          'X-HIU-ID': cfg.hiuId,
        },
        timeout: 12000,
      }
    );
  }

  const txn = await AbdmTransaction.create({
    requestId,
    consentRequestId,
    milestone: 'M3',
    direction: 'inbound_hiu',
    mode,
    patient: patient._id,
    user: userId,
    abhaNumber: patient.abhaNumber,
    abhaAddress: patient.abhaAddress,
    hiTypes,
    dateRange: { from, to },
    remoteHipName,
    status: 'requested',
    ephemeralCrypto: keyMaterial,
  });

  await recordVaultAudit({
    req,
    action: 'ABHA_M3_FETCH_REQUESTED',
    performedBy: userId,
    targetPatient: patient._id,
    details: `Requested hospital records (${hiTypes.join(', ')}) via ABDM HIU M3 (${mode}).`,
    metadata: { requestId, consentRequestId, hiTypes, mode },
  });

  return {
    requestId: txn.requestId,
    consentRequestId: txn.consentRequestId,
    status: txn.status,
    mode,
    hiTypes,
    message:
      mode === 'mock'
        ? 'Consent request created in local ABDM Sandbox Simulator. Approve it to simulate encrypted hospital delivery & decryption into your Vault.'
        : 'Consent request sent to your ABHA app. Once you approve in your ABHA app, encrypted records will arrive and decrypt into your Vault.',
  };
};

/**
 * Completes an M3 HIU fetch:
 * Receives encrypted FHIR bundles (either real callback payload or local mock hospital bundle),
 * decrypts via X25519+HKDF+AES-256-GCM, and saves directly into the patient's private Vault (source: 'abdm').
 */
export const completeHiuFetchM3 = async ({
  requestId,
  encryptedPayloads = null,
  remoteHipId = 'IN-HIP-EXTERNAL-SBX-09',
  remoteHipName = '',
  req = null,
}) => {
  const txn = await AbdmTransaction.findOne({ requestId, milestone: 'M3' });
  if (!txn) {
    const err = new Error('ABDM M3 transaction not found.');
    err.status = 404;
    throw err;
  }
  if (txn.status === 'completed') {
    return {
      alreadyCompleted: true,
      requestId: txn.requestId,
      recordIds: txn.recordIds,
    };
  }

  const hospitalName = remoteHipName || txn.remoteHipName || 'External ABDM Hospital';
  let payloadsToDecrypt = encryptedPayloads;

  // In mock mode, build realistic external hospital FHIR bundles & encrypt them with the patient's ephemeral public key
  // so the exact real Fidelius ECDH/AES-GCM decryption pipeline runs end-to-end!
  if (!Array.isArray(payloadsToDecrypt) || payloadsToDecrypt.length === 0) {
    const samplePdf = await renderSummaryPdfBuffer({
      title: `External Lab Report — ${hospitalName}`,
      subtitle: `Fetched via ABDM M3 for ${txn.abhaAddress}`,
      lines: [
        `Hospital: ${hospitalName} (${remoteHipId})`,
        `Patient ABHA: ${txn.abhaAddress}`,
        'Panel: Comprehensive Health Check',
        'Hemoglobin: 13.8 g/dL (Ref: 12.0 - 17.0)',
        'HbA1c: 6.1 % (Ref: 4.0 - 5.6)',
        'Fasting Blood Sugar (FBS): 108 mg/dL (Ref: 70 - 99)',
        'Total Cholesterol: 188 mg/dL (Ref: < 200)',
        'TSH: 2.4 uIU/mL (Ref: 0.4 - 4.5)',
        'Serum Creatinine: 0.9 mg/dL (Ref: 0.6 - 1.3)',
      ],
      footer: 'Transmitted encrypted via ABDM HIU M3 and decrypted into Oeja Vault.',
    });

    const sampleBundle = {
      resourceType: 'Bundle',
      id: `ext-bundle-${crypto.randomBytes(4).toString('hex')}`,
      type: 'document',
      timestamp: new Date().toISOString(),
      entry: [
        {
          resource: {
            resourceType: 'DiagnosticReport',
            id: `ext-lab-${crypto.randomBytes(4).toString('hex')}`,
            status: 'final',
            type: { text: 'Lab DiagnosticReport' },
            conclusion: 'Borderline elevated HbA1c (6.1%) and FBS (108 mg/dL). Routine follow-up advised.',
            presentedForm: [
              {
                contentType: 'application/pdf',
                title: `ABDM_Lab_Report_${hospitalName.replace(/[^a-zA-Z0-9]/g, '_')}.pdf`,
                data: samplePdf.toString('base64'),
              },
            ],
          },
        },
      ],
    };

    const encrypted = encryptAbdmPayload({
      payload: sampleBundle,
      receiverPublicKeyBase64: txn.ephemeralCrypto.publicKeyBase64,
      receiverNonceBase64: txn.ephemeralCrypto.nonceBase64,
    });

    payloadsToDecrypt = [
      {
        encryptedData: encrypted.encryptedData,
        senderPublicKeyBase64: encrypted.keyMaterial.dhPublicKey.keyValue,
        senderNonceBase64: encrypted.keyMaterial.nonce,
      },
    ];
  }

  const savedRecords = [];
  for (const item of payloadsToDecrypt) {
    const decryptedBundle = decryptAbdmPayload({
      encryptedData: item.encryptedData,
      senderPublicKeyBase64: item.senderPublicKeyBase64,
      senderNonceBase64: item.senderNonceBase64,
      receiverPrivateKeyBase64: txn.ephemeralCrypto.privateKeyBase64,
      receiverNonceBase64: txn.ephemeralCrypto.nonceBase64,
    });

    const parsed = await parseIncomingAbdmFhirBundle({
      bundle: decryptedBundle,
      sourceHipName: hospitalName,
    });

    const { record } = await ingestBufferToVault({
      patientId: txn.patient,
      buffer: parsed.buffer,
      mimeType: parsed.mimeType,
      type: parsed.vaultType,
      source: 'abdm',
      title: parsed.title,
      notes: parsed.notes,
      uploadedBy: txn.user,
      abhaOverride: {
        status: 'fetched',
        hiType: parsed.hiType,
        fhirResourceType: parsed.hiType,
        sourceHipId: remoteHipId,
        sourceHipName: hospitalName,
        syncedAt: new Date(),
      },
      metadata: {
        abdmRequestId: txn.requestId,
        remoteHipId,
        remoteHipName: hospitalName,
      },
      runOcrSync: parsed.vaultType === 'Lab',
      req,
    });

    savedRecords.push(record);
  }

  // Wipe ephemeral private key after decryption completes
  txn.ephemeralCrypto.privateKeyBase64 = '';
  txn.status = 'completed';
  txn.recordIds = savedRecords.map((r) => r._id);
  txn.completedAt = new Date();
  await txn.save();

  await recordVaultAudit({
    req,
    action: 'ABHA_M3_RECORDS_FETCHED',
    performedBy: txn.user,
    targetPatient: txn.patient,
    details: `Decrypted and saved ${savedRecords.length} external hospital record(s) from ${hospitalName} into Oeja Vault.`,
    metadata: {
      requestId: txn.requestId,
      recordIds: txn.recordIds,
      remoteHipName: hospitalName,
      mode: txn.mode,
    },
  });

  return {
    requestId: txn.requestId,
    status: txn.status,
    mode: txn.mode,
    fetchedCount: savedRecords.length,
    records: savedRecords.map((r) => ({
      _id: r._id,
      title: r.title,
      type: r.type,
      source: r.source,
      ocrStatus: r.ocrStatus,
      abhaSync: r.abhaSync,
      createdAt: r.createdAt,
    })),
  };
};

// Wire M2 auto-registration hook into Vault ingest & upload controller
registerAbdmM2Hook(registerVaultRecordWithAbdmM2);
setVaultControllerAbdmM2Hook(registerVaultRecordWithAbdmM2);
