//  verify an ABHA by OTP and link it to the logged-in patient.
// Flow (blueprint §4.2): init -> OTP to patient -> confirm -> fetch ABHA profile
// -> match name + year of birth -> save AbhaLink.

import crypto from 'node:crypto';
import Redis from 'ioredis';
import abdmConfig from '../config/abdm.js';
import abdmClient, { AbdmError } from './abdmClient.service.js';
import AbhaLink from '../models/AbhaLink.js';
import Patient from '../models/Patient.js';
import User from '../models/User.js';
import Consent from '../models/Consent.js';
import AuditLog from '../models/AuditLog.js';
import logger from '../utils/logger.js';
import {
  formatAbhaNumber,
  normalizeAbhaAddress,
  maskAbhaNumber,
  maskAbhaAddress,
  matchName,
  matchYearOfBirth,
  birthYearIST,
} from '../utils/abhaMatch.js';

const TXN_TTL_SECONDS = 600; // ABDM OTPs are short-lived; 10 min is the upper bound for our state
const MAX_OTP_ATTEMPTS = 5;

export class AbhaError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

export function createAbhaRedisClient(env = process.env, RedisCtor = Redis, loggerImpl = logger) {
  const isProduction = env.NODE_ENV === 'production' || env.APP_ENV === 'production';

  const realRedis = new RedisCtor(env.REDIS_URL, {
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    connectTimeout: 3000,
    commandTimeout: 3000,
    retryStrategy: (times) => (isProduction
      ? Math.min(times * 200, 3000)
      : Math.min(times * 500, 30_000)),
  });

  let redisWarned = false;
  realRedis.on('ready', () => {
    redisWarned = false;
  });
  realRedis.on('error', (error) => {
    if (!redisWarned || isProduction) {
      redisWarned = true;
      loggerImpl.warn('ABHA Redis error', {
        errorName: error.name,
        message: error.message,
        ...(isProduction ? {} : { fallback: 'using in-memory dev store while Redis is offline' }),
      });
    }
  });

  if (isProduction) {
    return realRedis;
  }

  // Development-only resilient fallback: uses real Redis whenever connected,
  // and falls back to an in-memory TTL store when local Redis is not running.
  const store = new Map(); // key -> { value: string, expiresAt: number | null }
  let fallbackWarned = false;

  const isRealReady = () => realRedis && realRedis.status === 'ready';
  const warnFallbackOnce = () => {
    if (!fallbackWarned) {
      fallbackWarned = true;
      loggerImpl.warn(
        'ABHA Redis unavailable in development mode — using in-memory dev transaction store. Production strictly requires Redis.'
      );
    }
  };

  const getEntry = (key) => {
    const entry = store.get(key);
    if (!entry) return null;
    if (entry.expiresAt !== null && entry.expiresAt <= Date.now()) {
      store.delete(key);
      return null;
    }
    return entry;
  };

  return {
    get status() {
      return isRealReady() ? realRedis.status : 'ready';
    },
    async get(key) {
      if (isRealReady()) return realRedis.get(key);
      warnFallbackOnce();
      const entry = getEntry(key);
      return entry ? entry.value : null;
    },
    async set(key, value, mode, duration) {
      if (isRealReady()) {
        if (mode === 'EX') return realRedis.set(key, value, 'EX', duration);
        if (mode === 'KEEPTTL') return realRedis.set(key, value, 'KEEPTTL');
        return realRedis.set(key, value);
      }
      warnFallbackOnce();
      let expiresAt = null;
      if (mode === 'EX' && duration !== undefined) {
        expiresAt = Date.now() + Number(duration) * 1000;
      } else if (mode === 'KEEPTTL') {
        const existing = getEntry(key);
        expiresAt = existing ? existing.expiresAt : null;
      }
      store.set(key, { value: String(value), expiresAt });
      return 'OK';
    },
    async del(...keys) {
      if (isRealReady()) return realRedis.del(...keys);
      warnFallbackOnce();
      let deleted = 0;
      for (const key of keys) {
        if (store.delete(key)) deleted += 1;
      }
      return deleted;
    },
    disconnect() {
      store.clear();
      return realRedis?.disconnect?.();
    },
  };
}

let abhaRedisInstance = null;
const getAbhaRedis = () => {
  if (!abhaRedisInstance) {
    abhaRedisInstance = createAbhaRedisClient();
  }
  return abhaRedisInstance;
};

export const disconnectAbhaRedis = () => {
  if (!abhaRedisInstance) return;
  const instance = abhaRedisInstance;
  abhaRedisInstance = null;
  return instance.disconnect?.();
};

const txnKey = (userId) => `abha:m1:txn:${userId}`;
const sha256 = (value) => crypto.createHash('sha256').update(String(value)).digest('hex');

const withRedis = async (fn) => {
  try {
    return await fn();
  } catch (error) {
    logger.error('ABHA Redis operation failed', { errorName: error.name, message: error.message });
    throw new AbhaError(503, 'ABHA_STATE_UNAVAILABLE', 'ABHA verification is temporarily unavailable. Please try again.');
  }
};

const ensureEnabled = () => {
  if (!abdmConfig.enabled) throw new AbhaError(503, 'ABHA_DISABLED', 'ABHA linking is not enabled on this server.');
};

const getPatientOrThrow = async (userId) => {
  const patient = await Patient.findOne({ user: userId });
  if (!patient) throw new AbhaError(404, 'PATIENT_NOT_FOUND', 'Patient profile not found.');
  return patient;
};

// [TEMPORARY] Until the consent module (v2 §8.2) exists, read the existing Consent
// collection directly. OejaScan already writes abha_share consents here (patient = User id).
const hasAbhaConsent = (userId) =>
  Consent.exists({ patient: userId, purpose: 'abha_share', granted: true, withdrawnAt: null });

const audit = (req, action, patientId, details) =>
  AuditLog.create({
    action,
    performedBy: req.user._id,
    targetPatient: patientId,
    details: `${details} IP=${req.ip || req.socket?.remoteAddress || 'unknown'}`,
  }).catch((error) => logger.error('ABHA audit write failed', { action, errorName: error.name }));

const toLinkView = (link) =>
  link && {
    id: link._id,
    abhaNumberMasked: maskAbhaNumber(link.abhaNumber),
    abhaAddress: link.abhaAddress || '',
    nameOnAbha: link.nameOnAbha || '',
    yearOfBirth: link.yearOfBirth || null,
    linkedAt: link.linkedAt,
    abdmEnv: link.verification?.abdmEnv,
  };

// ── Status ──────────────────────────────────────────────────────────────────
export const getAbhaStatus = async (req) => {
  const patient = await getPatientOrThrow(req.user._id);
  const [link, consent] = await Promise.all([
    AbhaLink.findOne({ patient: patient._id, status: 'linked' }),
    hasAbhaConsent(req.user._id),
  ]);
  return { abdmEnv: abdmConfig.env, consentGiven: Boolean(consent), link: toLinkView(link) };
};

// ── Consent ─────────────────────────────────────────────────────────────────
export const giveAbhaConsent = async (req) => {
  const patient = await getPatientOrThrow(req.user._id);
  if (!(await hasAbhaConsent(req.user._id))) {
    await Consent.create({
      patient: req.user._id,
      purpose: 'abha_share',
      granted: true,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'] || '',
    });
    await audit(req, 'CONSENT_GRANTED', patient._id, 'Consent abha_share granted.');
  }
  return { consentGiven: true };
};

// ── Step 1: send OTP ────────────────────────────────────────────────────────
export const initAbhaVerification = async (req) => {
  ensureEnabled();
  const { loginHint, otpChannel } = req.body;
  const userId = req.user._id;

  const [patient, user] = await Promise.all([getPatientOrThrow(userId), User.findById(userId).select('firstName lastName')]);
  if (!(await hasAbhaConsent(userId))) {
    throw new AbhaError(403, 'CONSENT_REQUIRED', 'Please give ABHA consent before linking.');
  }
  if (await AbhaLink.exists({ patient: patient._id, status: 'linked' })) {
    throw new AbhaError(409, 'ABHA_ALREADY_LINKED', 'An ABHA is already linked. Unlink it first to link a different one.');
  }
  // Check before sending an OTP: without these we cannot do the identity match.
  if (!user?.firstName || !patient.dateOfBirth) {
    throw new AbhaError(422, 'PROFILE_INCOMPLETE', 'Add your full name and date of birth in My Profile before linking ABHA.');
  }

  const abhaId = loginHint === 'abha-number' ? formatAbhaNumber(req.body.abhaId) : normalizeAbhaAddress(req.body.abhaId);
  const { txnId } = await abdmClient.requestOtp({ loginHint, abhaId, otpChannel });

  const txn = { txnId, loginHint, otpChannel, abhaIdHash: sha256(abhaId), attempts: 0 };
  if (abdmConfig.isMock) {
    const digits = BigInt(`0x${sha256(abhaId).slice(0, 15)}`).toString().padStart(12, '0').slice(0, 12);
    txn.mock = {
      abhaNumber: loginHint === 'abha-number' ? abhaId : formatAbhaNumber(`91${digits}`),
      abhaAddress: loginHint === 'abha-address' ? abhaId : `${user.firstName.toLowerCase().replace(/[^a-z]/g, '') || 'user'}.${abhaId.slice(-4)}@sbx`,
      name: `${user.firstName} ${user.lastName || ''}`.trim(),
      yearOfBirth: birthYearIST(patient.dateOfBirth),
    };
  }
  await withRedis(() => getAbhaRedis().set(txnKey(userId), JSON.stringify(txn), 'EX', TXN_TTL_SECONDS));

  const masked = loginHint === 'abha-number' ? maskAbhaNumber(abhaId) : maskAbhaAddress(abhaId);
  await audit(req, 'ABHA_OTP_REQUESTED', patient._id, `ABHA OTP requested for ${masked} via ${otpChannel}.`);

  return {
    otpChannel,
    expiresInSeconds: TXN_TTL_SECONDS,
    message: otpChannel === 'aadhaar'
      ? 'OTP sent to the mobile number linked with your Aadhaar.'
      : 'OTP sent to the mobile number linked with your ABHA.',
    ...(abdmConfig.isMock ? { mockHint: `Mock mode: use OTP ${abdmConfig.mockOtp}` } : {}),
  };
};

// ── Step 2: confirm OTP, match identity, link ───────────────────────────────
export const confirmAbhaVerification = async (req) => {
  ensureEnabled();
  const userId = req.user._id;
  const key = txnKey(userId);

  const raw = await withRedis(() => getAbhaRedis().get(key));
  if (!raw) throw new AbhaError(410, 'ABHA_TXN_EXPIRED', 'Your OTP session has expired. Please request a new OTP.');
  const txn = JSON.parse(raw);

  if (txn.attempts >= MAX_OTP_ATTEMPTS) {
    await withRedis(() => getAbhaRedis().del(key));
    throw new AbhaError(429, 'ABHA_OTP_LOCKED', 'Too many incorrect OTPs. Please request a new OTP.');
  }

  const [patient, user] = await Promise.all([getPatientOrThrow(userId), User.findById(userId).select('firstName lastName')]);

  let profile;
  try {
    profile = await abdmClient.verifyOtpAndGetProfile({ ...txn, otp: req.body.otp });
  } catch (error) {
    if (error instanceof AbdmError && error.code === 'ABHA_OTP_INVALID') {
      txn.attempts += 1;
      await withRedis(() => getAbhaRedis().set(key, JSON.stringify(txn), 'KEEPTTL'));
      const left = MAX_OTP_ATTEMPTS - txn.attempts;
      throw new AbhaError(400, 'ABHA_OTP_INVALID', `OTP is incorrect or has expired. ${left} attempt(s) left.`);
    }
    throw error;
  }
  // OTP consumed: the transaction cannot be reused, whatever happens next.
  await withRedis(() => getAbhaRedis().del(key));

  const abhaNumber = formatAbhaNumber(profile.abhaNumber) || undefined;
  const abhaAddress = normalizeAbhaAddress(profile.abhaAddress) || undefined;
  if (!abhaNumber && !abhaAddress) {
    throw new AbhaError(502, 'ABDM_PROFILE_EMPTY', 'ABDM did not return an ABHA number or address. Please try again.');
  }

  // The verified account must be the one the patient typed in.
  if (txn.loginHint === 'abha-number' && sha256(abhaNumber) !== txn.abhaIdHash) {
    await audit(req, 'ABHA_VERIFY_FAILED', patient._id, 'ABDM returned a different ABHA number than entered.');
    throw new AbhaError(409, 'ABHA_ID_MISMATCH', 'The verified ABHA does not match the number you entered.');
  }

  const nameMatched = matchName(user, profile.name);
  const yearOfBirthMatched = matchYearOfBirth(patient.dateOfBirth, profile.yearOfBirth);
  const masked = maskAbhaNumber(abhaNumber) || maskAbhaAddress(abhaAddress);

  if (!nameMatched || !yearOfBirthMatched) {
    await audit(req, 'ABHA_VERIFY_FAILED', patient._id, `Identity mismatch for ${masked}: name=${nameMatched} yob=${yearOfBirthMatched}.`);
    throw new AbhaError(
      409,
      'ABHA_PROFILE_MISMATCH',
      'The name or year of birth on this ABHA does not match your Oeja profile. Check My Profile and try again.',
      { mismatch: { name: !nameMatched, yearOfBirth: !yearOfBirthMatched } }
    );
  }

  const taken = await AbhaLink.exists({
    status: 'linked',
    patient: { $ne: patient._id },
    $or: [abhaNumber && { abhaNumber }, abhaAddress && { abhaAddress }].filter(Boolean),
  });
  if (taken) {
    await audit(req, 'ABHA_VERIFY_FAILED', patient._id, `${masked} is already linked to another Oeja account.`);
    throw new AbhaError(409, 'ABHA_LINKED_ELSEWHERE', 'This ABHA is already linked to another Oeja account.');
  }

  let link;
  try {
    link = await AbhaLink.create({
      patient: patient._id,
      user: userId,
      abhaNumber,
      abhaAddress,
      nameOnAbha: profile.name,
      yearOfBirth: profile.yearOfBirth,
      gender: profile.gender,
      verification: {
        method: 'otp',
        loginHint: txn.loginHint,
        otpChannel: txn.otpChannel,
        abdmEnv: abdmConfig.env,
        nameMatched,
        yearOfBirthMatched,
      },
    });
  } catch (error) {
    if (error.code === 11000) throw new AbhaError(409, 'ABHA_ALREADY_LINKED', 'This ABHA, or another ABHA for your account, is already linked.');
    throw error;
  }

  // Back-compat: old screens (e.g. Rekha booking) still read Patient.abhaNumber / abhaAddress.
  // Remove once every reader uses AbhaLink.
  await Patient.updateOne({ _id: patient._id }, { $set: { abhaNumber: abhaNumber || '', abhaAddress: abhaAddress || '' } });

  await audit(req, 'ABHA_LINKED', patient._id, `ABHA ${masked} linked (${abdmConfig.env}).`);
  return { link: toLinkView(link) };
};

// ── Unlink ──────────────────────────────────────────────────────────────────
export const unlinkAbha = async (req) => {
  const patient = await getPatientOrThrow(req.user._id);
  const link = await AbhaLink.findOneAndUpdate(
    { patient: patient._id, status: 'linked' },
    { $set: { status: 'unlinked', unlinkedAt: new Date() } },
    { new: true }
  );
  if (!link) throw new AbhaError(404, 'ABHA_NOT_LINKED', 'No ABHA is linked to your account.');

  await Patient.updateOne(
    { _id: patient._id, abhaNumber: link.abhaNumber || '' },
    { $set: { abhaNumber: '', abhaAddress: '' } }
  );
  const masked = maskAbhaNumber(link.abhaNumber) || maskAbhaAddress(link.abhaAddress);
  await audit(req, 'ABHA_UNLINKED', patient._id, `ABHA ${masked} unlinked.`);
  return { unlinked: true };
};
