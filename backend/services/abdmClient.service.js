//  thin client for the ABDM gateway + ABHA V3 APIs.
// The abha service must call ABDM only through this file (blueprint §7: use adapters).
//
// Every ABDM path below is marked [VERIFY]. They come from the V3 reference guide and
// developer forum threads, not from the official sandbox docs. Check each one against
// https://sandbox.abdm.gov.in (V3 APIs) before testing with real sandbox credentials.

import crypto from 'node:crypto';
import axios from 'axios';
import abdmConfig from '../config/abdm.js';
import logger from '../utils/logger.js';

export class AbdmError extends Error {
  constructor(message, { status = 502, code = 'ABDM_ERROR', upstreamStatus } = {}) {
    super(message);
    this.name = 'AbdmError';
    this.status = status;
    this.code = code;
    this.upstreamStatus = upstreamStatus;
  }
}

const http = axios.create({ timeout: abdmConfig.timeoutMs });

const baseHeaders = () => ({
  'Content-Type': 'application/json',
  'REQUEST-ID': crypto.randomUUID(),
  TIMESTAMP: new Date().toISOString(),
});

// ── Gateway session token (cached) ──────────────────────────────────────────
let session = { token: null, expiresAt: 0 };

const getSessionToken = async () => {
  if (session.token && Date.now() < session.expiresAt) return session.token;
  // [VERIFY] POST {gateway}/v3/sessions
  const { data } = await http.post(
    `${abdmConfig.gatewayUrl}/v3/sessions`,
    { clientId: abdmConfig.clientId, clientSecret: abdmConfig.clientSecret, grantType: 'client_credentials' },
    { headers: { ...baseHeaders(), 'X-CM-ID': abdmConfig.cmId } }
  );
  if (!data?.accessToken) throw new AbdmError('ABDM session token missing in response');
  const ttlSeconds = Number(data.expiresIn) || 600;
  session = { token: data.accessToken, expiresAt: Date.now() + Math.max(ttlSeconds - 60, 30) * 1000 };
  return session.token;
};

// ── ABHA public key for RSA-OAEP encryption of ABHA IDs and OTPs (cached) ───
let publicKey = { pem: null, expiresAt: 0 };

const getPublicKeyPem = async () => {
  if (publicKey.pem && Date.now() < publicKey.expiresAt) return publicKey.pem;
  const token = await getSessionToken();
  // [VERIFY] GET {abha}/v3/profile/public/certificate
  const { data } = await http.get(`${abdmConfig.abhaBaseUrl}/v3/profile/public/certificate`, {
    headers: { ...baseHeaders(), Authorization: `Bearer ${token}` },
  });
  const raw = String(data?.publicKey || '').replace(/-----(BEGIN|END) PUBLIC KEY-----|\s/g, '');
  if (!raw) throw new AbdmError('ABHA public key missing in response');
  const pem = `-----BEGIN PUBLIC KEY-----\n${raw.match(/.{1,64}/g).join('\n')}\n-----END PUBLIC KEY-----`;
  publicKey = { pem, expiresAt: Date.now() + 6 * 60 * 60 * 1000 };
  return pem;
};

// [VERIFY] ABDM documents "RSA/ECB/OAEPWithSHA-1AndMGF1Padding".
const encrypt = async (plainText) => {
  const pem = await getPublicKeyPem();
  return crypto
    .publicEncrypt({ key: pem, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha1' }, Buffer.from(String(plainText)))
    .toString('base64');
};

const authedHeaders = async (extra = {}) => ({
  ...baseHeaders(),
  Authorization: `Bearer ${await getSessionToken()}`,
  ...extra,
});

// ABHA number vs ABHA address use different V3 endpoints. [VERIFY] all four paths.
const FLOWS = {
  'abha-number': {
    requestOtp: '/v3/profile/login/request/otp',
    verifyOtp: '/v3/profile/login/verify',
    profile: '/v3/profile/account',
    scope: (channel) => ['abha-login', channel === 'aadhaar' ? 'aadhaar-verify' : 'mobile-verify'],
  },
  'abha-address': {
    requestOtp: '/v3/phr/web/login/abha/request/otp',
    verifyOtp: '/v3/phr/web/login/abha/verify',
    profile: '/v3/phr/web/login/profile/abha-profile',
    scope: (channel) => ['abha-address-login', channel === 'aadhaar' ? 'aadhaar-verify' : 'mobile-verify'],
  },
};

/** Map any ABDM profile shape to the fields M1 needs. Field names vary between endpoints. */
export const normalizeAbhaProfile = (p = {}) => {
  const joined = [p.firstName, p.middleName, p.lastName].filter(Boolean).join(' ');
  return {
    abhaNumber: p.ABHANumber || p.abhaNumber || p.healthIdNumber || '',
    abhaAddress: p.preferredAbhaAddress || p.abhaAddress || (Array.isArray(p.phrAddress) ? p.phrAddress[0] : p.phrAddress) || '',
    name: p.name || p.fullName || joined,
    yearOfBirth: Number(p.yearOfBirth) || null,
    gender: p.gender || '',
  };
};

const toAbdmError = (error, step) => {
  if (error instanceof AbdmError) return error;
  const upstreamStatus = error.response?.status;
  // Log status + ABDM error code only; never the body (may contain PII).
  logger.warn('ABDM call failed', {
    step,
    upstreamStatus,
    abdmCode: error.response?.data?.code || error.response?.data?.error?.code,
    errorName: error.name,
  });
  if (upstreamStatus === 401 || upstreamStatus === 403) {
    session = { token: null, expiresAt: 0 };
    return new AbdmError('ABDM rejected our credentials. Check ABDM_CLIENT_ID / ABDM_CLIENT_SECRET.', { status: 502, code: 'ABDM_AUTH', upstreamStatus });
  }
  if (upstreamStatus >= 400 && upstreamStatus < 500) {
    const message = step === 'verifyOtp'
      ? 'OTP is incorrect or has expired.'
      : 'ABHA not found, or ABDM could not send an OTP for it.';
    return new AbdmError(message, { status: 400, code: step === 'verifyOtp' ? 'ABHA_OTP_INVALID' : 'ABHA_INIT_FAILED', upstreamStatus });
  }
  return new AbdmError('ABDM is not reachable right now. Please try again later.', { status: 502, code: 'ABDM_UNAVAILABLE', upstreamStatus });
};

// ── Real client (sandbox / production) ──────────────────────────────────────
const realClient = {
  /**
   * Task 6: tells the ABDM gateway where to send callbacks (our /abdm bridge URL).
   * [VERIFY] PATCH {gateway}/v3/bridge/url – confirm path and body against the official sandbox docs.
   */
  async registerBridgeUrl(url) {
    try {
      await http.patch(`${abdmConfig.gatewayUrl}/v3/bridge/url`, { url }, { headers: await authedHeaders({ 'X-CM-ID': abdmConfig.cmId }) });
      return { registered: true, url };
    } catch (error) {
      throw toAbdmError(error, 'registerBridgeUrl');
    }
  },

  /** Sends an OTP to the patient. Returns { txnId }. */
  async requestOtp({ loginHint, abhaId, otpChannel }) {
    const flow = FLOWS[loginHint];
    try {
      const { data } = await http.post(
        `${abdmConfig.abhaBaseUrl}${flow.requestOtp}`,
        {
          scope: flow.scope(otpChannel),
          loginHint,
          loginId: await encrypt(abhaId),
          otpSystem: otpChannel === 'aadhaar' ? 'aadhaar' : 'abdm',
        },
        { headers: await authedHeaders() }
      );
      if (!data?.txnId) throw new AbdmError('ABDM did not return a transaction ID', { code: 'ABHA_INIT_FAILED' });
      return { txnId: data.txnId };
    } catch (error) {
      throw toAbdmError(error, 'requestOtp');
    }
  },

  /** Confirms the OTP, then fetches the ABHA profile. Returns a normalised profile. */
  async verifyOtpAndGetProfile({ loginHint, otpChannel, txnId, otp }) {
    const flow = FLOWS[loginHint];
    let userToken;
    try {
      const { data } = await http.post(
        `${abdmConfig.abhaBaseUrl}${flow.verifyOtp}`,
        {
          scope: flow.scope(otpChannel),
          authData: { authMethods: ['otp'], otp: { txnId, otpValue: await encrypt(otp) } },
        },
        { headers: await authedHeaders() }
      );
      // [VERIFY] abha-number returns { token }, abha-address returns { tokens: { token } }.
      userToken = data?.token || data?.tokens?.token;
      if (!userToken || (data?.authResult && data.authResult !== 'success')) {
        throw new AbdmError('OTP is incorrect or has expired.', { status: 400, code: 'ABHA_OTP_INVALID' });
      }
    } catch (error) {
      throw toAbdmError(error, 'verifyOtp');
    }

    try {
      const { data } = await http.get(`${abdmConfig.abhaBaseUrl}${flow.profile}`, {
        headers: await authedHeaders({ 'X-token': `Bearer ${userToken}` }),
      });
      return normalizeAbhaProfile(data);
    } catch (error) {
      throw toAbdmError(error, 'getProfile');
    }
  },
};

// ── Mock client (ABDM_ENV=mock): no network, OTP 123456 ─────────────────────
// The mock profile copies the patient's own Oeja name and birth year unless
// ABDM_MOCK_NAME / ABDM_MOCK_YOB are set (set them to test the mismatch path).
const mockClient = {
  async registerBridgeUrl(url) {
    return { registered: true, url, mock: true };
  },
  async requestOtp() {
    return { txnId: `mock-${crypto.randomUUID()}` };
  },
  async verifyOtpAndGetProfile({ otp, mock }) {
    if (otp !== abdmConfig.mockOtp) {
      throw new AbdmError('OTP is incorrect or has expired.', { status: 400, code: 'ABHA_OTP_INVALID' });
    }
    return {
      abhaNumber: mock.abhaNumber,
      abhaAddress: mock.abhaAddress,
      name: process.env.ABDM_MOCK_NAME || mock.name,
      yearOfBirth: Number(process.env.ABDM_MOCK_YOB) || mock.yearOfBirth,
      gender: '',
    };
  },
};

const abdmClient = abdmConfig.isMock ? mockClient : realClient;
export default abdmClient;
