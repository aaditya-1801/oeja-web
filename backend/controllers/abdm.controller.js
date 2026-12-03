import mongoose from 'mongoose';
import Patient from '../models/Patient.js';
import MedicalRecord from '../models/MedicalRecord.js';
import CareContext from '../models/CareContext.js';
import AbdmTransaction from '../models/AbdmTransaction.js';
import logger from '../utils/logger.js';
import { hasActiveVaultConsent } from '../services/vaultConsent.service.js';
import {
  completeHiuFetchM3,
  fulfillHipDataRequestM2,
  getAbdmConfigSummary,
  initiateAbhaLinkM1,
  initiateHiuFetchM3,
  registerVaultRecordWithAbdmM2,
  verifyAbhaLinkM1,
} from '../services/abdm/abdmClient.service.js';
import { VAULT_RECORD_TYPES } from '../constants/vault.js';

export const getAbdmStatus = async (req, res) => {
  try {
    const patient = await Patient.findOne({ user: req.user._id }).lean();
    if (!patient) return res.status(404).json({ message: 'Patient profile not found.' });

    const [abhaShareConsented, careContexts, transactions] = await Promise.all([
      hasActiveVaultConsent(req.user._id, 'abha_share'),
      CareContext.find({
        $or: [{ patient: req.user._id }, { patientProfile: patient._id }],
      })
        .sort({ createdAt: -1 })
        .limit(30)
        .lean(),
      AbdmTransaction.find({ patient: patient._id })
        .select('-ephemeralCrypto.privateKeyBase64')
        .sort({ createdAt: -1 })
        .limit(30)
        .lean(),
    ]);

    return res.json({
      config: getAbdmConfigSummary(),
      abha: {
        linked: Boolean(patient.abhaVerified),
        abhaNumber: patient.abhaNumber || '',
        abhaAddress: patient.abhaAddress || '',
        verifiedAt: patient.abhaVerifiedAt || null,
        linkMode: patient.abhaLinkMode || '',
        abhaShareConsented,
        autoShareTypes: patient.abhaAutoShareTypes || ['Report', 'Prescription', 'Lab', 'Discharge'],
      },
      careContexts,
      transactions,
    });
  } catch (error) {
    logger.error('ABDM getAbdmStatus failed', { userId: req.user?._id, error });
    return res.status(500).json({ message: 'Unable to load ABHA / ABDM status.' });
  }
};

export const updateAbhaAutoSharePreferences = async (req, res) => {
  try {
    const { autoShareTypes } = req.body;
    if (
      !Array.isArray(autoShareTypes) ||
      autoShareTypes.some((t) => !VAULT_RECORD_TYPES.includes(t))
    ) {
      return res.status(400).json({ message: 'Provide valid Vault record types.' });
    }
    const patient = await Patient.findOneAndUpdate(
      { user: req.user._id },
      { $set: { abhaAutoShareTypes: [...new Set(autoShareTypes)] } },
      { new: true }
    );
    if (!patient) return res.status(404).json({ message: 'Patient profile not found.' });
    return res.json({
      message: 'ABHA auto-share preferences updated.',
      autoShareTypes: patient.abhaAutoShareTypes,
    });
  } catch (error) {
    logger.error('ABDM updateAbhaAutoSharePreferences failed', { error });
    return res.status(500).json({ message: 'Unable to update ABHA preferences.' });
  }
};

// M1: Link ABHA
export const startAbhaLinkM1 = async (req, res) => {
  try {
    const patient = await Patient.findOne({ user: req.user._id }).select('_id');
    if (!patient) return res.status(404).json({ message: 'Patient profile not found.' });

    const result = await initiateAbhaLinkM1({
      userId: req.user._id,
      patientId: patient._id,
      abhaNumber: req.body.abhaNumber,
      abhaAddress: req.body.abhaAddress,
      req,
    });
    return res.status(200).json(result);
  } catch (error) {
    logger.warn('ABDM M1 init failed', { error: error.message });
    return res.status(error.status || 500).json({
      message: error.message || 'Unable to initiate ABHA M1 OTP.',
    });
  }
};

export const confirmAbhaLinkM1 = async (req, res) => {
  try {
    const patient = await Patient.findOne({ user: req.user._id }).select('_id');
    if (!patient) return res.status(404).json({ message: 'Patient profile not found.' });

    const result = await verifyAbhaLinkM1({
      userId: req.user._id,
      patientId: patient._id,
      requestId: req.body.requestId,
      otp: req.body.otp,
      req,
    });
    return res.status(200).json(result);
  } catch (error) {
    logger.warn('ABDM M1 verify failed', { error: error.message });
    return res.status(error.status || 500).json({
      message: error.message || 'Unable to verify ABHA M1 OTP.',
    });
  }
};

// M2: Register Vault record & share encrypted bundle
export const registerRecordM2 = async (req, res) => {
  try {
    const { recordId } = req.params;
    if (!mongoose.isValidObjectId(recordId)) {
      return res.status(400).json({ message: 'Invalid record ID.' });
    }
    const patient = await Patient.findOne({ user: req.user._id });
    if (!patient) return res.status(404).json({ message: 'Patient profile not found.' });

    const record = await MedicalRecord.findOne({ _id: recordId, patient: patient._id });
    if (!record) return res.status(404).json({ message: 'Vault record not found.' });

    const careContext = await registerVaultRecordWithAbdmM2({
      patient,
      record,
      hiTypeOverride: req.body?.hiType || '',
      req,
    });

    return res.status(201).json({
      message: 'Record registered with ABDM (M2 CareContext).',
      careContext,
    });
  } catch (error) {
    logger.warn('ABDM M2 register failed', { error: error.message });
    return res.status(error.status || 500).json({
      message: error.message || 'Unable to register record with ABDM.',
    });
  }
};

export const simulateHipShareM2 = async (req, res) => {
  try {
    const patient = await Patient.findOne({ user: req.user._id }).select('_id');
    if (!patient) return res.status(404).json({ message: 'Patient profile not found.' });

    const result = await fulfillHipDataRequestM2({
      patientId: patient._id,
      careContextRefs: Array.isArray(req.body?.careContextRefs) ? req.body.careContextRefs : [],
      requestingHospital: req.body?.requestingHospital || 'Max Super Speciality (ABDM Sandbox HIU)',
      req,
    });

    return res.status(200).json({
      message: 'Encrypted FHIR records shared via ABDM M2.',
      ...result,
    });
  } catch (error) {
    logger.warn('ABDM M2 share failed', { error: error.message });
    return res.status(error.status || 500).json({
      message: error.message || 'Unable to share records via ABDM M2.',
    });
  }
};

// M3: HIU Fetch from other hospitals into Vault
export const requestHospitalFetchM3 = async (req, res) => {
  try {
    const patient = await Patient.findOne({ user: req.user._id }).select('_id');
    if (!patient) return res.status(404).json({ message: 'Patient profile not found.' });

    const result = await initiateHiuFetchM3({
      userId: req.user._id,
      patientId: patient._id,
      hiTypes: req.body?.hiTypes,
      fromDate: req.body?.fromDate,
      toDate: req.body?.toDate,
      remoteHipName: req.body?.remoteHipName,
      req,
    });

    return res.status(202).json(result);
  } catch (error) {
    logger.warn('ABDM M3 request failed', { error: error.message });
    return res.status(error.status || 500).json({
      message: error.message || 'Unable to initiate ABDM M3 fetch request.',
    });
  }
};

export const approveAndDecryptFetchM3 = async (req, res) => {
  try {
    const result = await completeHiuFetchM3({
      requestId: req.params.requestId,
      remoteHipName: req.body?.remoteHipName,
      req,
    });
    return res.status(200).json({
      message: 'External hospital records decrypted and saved in your Oeja Vault.',
      ...result,
    });
  } catch (error) {
    logger.warn('ABDM M3 completion failed', { error: error.message });
    return res.status(error.status || 500).json({
      message: error.message || 'Unable to complete ABDM M3 fetch.',
    });
  }
};

// ABDM Sandbox Gateway Webhooks (Callbacks)
export const handleAbdmHipDataRequestWebhook = async (req, res) => {
  try {
    const expectedSecret = process.env.ABDM_WEBHOOK_SECRET;
    if (expectedSecret && req.headers['x-abdm-webhook-secret'] !== expectedSecret) {
      return res.status(401).json({ message: 'Invalid ABDM webhook signature.' });
    }

    const { hiRequest } = req.body || {};
    const consentId = hiRequest?.consent?.id;
    const dataPushUrl = hiRequest?.dataPushUrl || '';
    const hiuPublicKeyBase64 = hiRequest?.keyMaterial?.dhPublicKey?.keyValue || '';
    const hiuNonceBase64 = hiRequest?.keyMaterial?.nonce || '';

    const careContextRef = req.body?.careContextReference;
    const ctx = careContextRef
      ? await CareContext.findOne({ careContextReference: careContextRef }).lean()
      : null;

    if (ctx?.patientProfile) {
      fulfillHipDataRequestM2({
        patientId: ctx.patientProfile,
        careContextRefs: [careContextRef],
        hiuPublicKeyBase64,
        hiuNonceBase64,
        dataPushUrl,
        consentArtefactId: consentId,
        requestingHospital: req.headers['x-hiu-id'] || 'ABDM Sandbox HIU',
        req,
      }).catch((err) => logger.warn('Async HIP webhook transfer error', { error: err.message }));
    }

    return res.status(202).json({ acknowledged: true });
  } catch (error) {
    logger.error('ABDM HIP webhook error', { error });
    return res.status(500).json({ message: 'Webhook processing failed.' });
  }
};

export const handleAbdmHiuTransferWebhook = async (req, res) => {
  try {
    const expectedSecret = process.env.ABDM_WEBHOOK_SECRET;
    if (expectedSecret && req.headers['x-abdm-webhook-secret'] !== expectedSecret) {
      return res.status(401).json({ message: 'Invalid ABDM webhook signature.' });
    }

    const { requestId, entries = [], keyMaterial = {} } = req.body || {};
    if (requestId && entries.length) {
      const encryptedPayloads = entries.map((e) => ({
        encryptedData: e.content,
        senderPublicKeyBase64: keyMaterial?.dhPublicKey?.keyValue,
        senderNonceBase64: keyMaterial?.nonce,
      }));
      completeHiuFetchM3({
        requestId,
        encryptedPayloads,
        remoteHipName: req.headers['x-hip-id'] || 'ABDM Sandbox Hospital',
        req,
      }).catch((err) => logger.warn('Async HIU transfer error', { error: err.message }));
    }

    return res.status(202).json({ acknowledged: true });
  } catch (error) {
    logger.error('ABDM HIU webhook error', { error });
    return res.status(500).json({ message: 'Webhook processing failed.' });
  }
};
