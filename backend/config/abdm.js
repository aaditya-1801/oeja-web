//  ABDM / ABHA configuration.
//
// ABDM_ENV values:
//   mock       – no network calls; OTP is always 123456. Local dev and demos only.
//   sandbox    – real ABDM sandbox (test ABHAs only). Needs ABDM_CLIENT_ID / ABDM_CLIENT_SECRET.
//   production – real ABDM. Needs explicit ABDM_GATEWAY_URL / ABHA_BASE_URL.
//   disabled   – ABHA endpoints return 503.


const ALLOWED_ENVS = ['mock', 'sandbox', 'production', 'disabled'];
const isProductionNode = process.env.NODE_ENV === 'production';

const env = (process.env.ABDM_ENV || (isProductionNode ? 'disabled' : 'mock')).trim().toLowerCase();

if (!ALLOWED_ENVS.includes(env)) {
  throw new Error(`ABDM_ENV must be one of ${ALLOWED_ENVS.join(', ')} (got "${env}")`);
}
if (isProductionNode && (env === 'mock' || env === 'sandbox')) {
  throw new Error(`Refusing to start: ABDM_ENV=${env} is not allowed when NODE_ENV=production`);
}

const SANDBOX_DEFAULTS = {
  gatewayUrl: 'https://dev.abdm.gov.in/api/hiecm/gateway',
  abhaBaseUrl: 'https://abhasbx.abdm.gov.in/abha/api',
  cmId: 'sbx',
};

const abdmConfig = Object.freeze({
  env,
  enabled: env !== 'disabled',
  isMock: env === 'mock',
  clientId: process.env.ABDM_CLIENT_ID || '',
  clientSecret: process.env.ABDM_CLIENT_SECRET || '',
  hipId: process.env.ABDM_HIP_ID || '',
  bridgeUrl: process.env.ABDM_BRIDGE_URL || '',
  gatewayUrl: process.env.ABDM_GATEWAY_URL || (env === 'sandbox' ? SANDBOX_DEFAULTS.gatewayUrl : ''),
  abhaBaseUrl: process.env.ABHA_BASE_URL || (env === 'sandbox' ? SANDBOX_DEFAULTS.abhaBaseUrl : ''),
  cmId: process.env.ABDM_CM_ID || (env === 'sandbox' ? SANDBOX_DEFAULTS.cmId : ''),
  timeoutMs: Number(process.env.ABDM_TIMEOUT_MS) || 15000,
  mockOtp: '123456',
  // Task 6: key used to encrypt raw callback bodies at rest (AES-256-GCM, 32 bytes as hex or base64).
  callbackEncKey: process.env.ABDM_CALLBACK_ENC_KEY || '',
  callbackBodyLimit: process.env.ABDM_CALLBACK_BODY_LIMIT || '1mb',
});

if (['sandbox', 'production'].includes(env)) {
  // Task 6: blueprint §4.6 / §7 – callback bodies must be stored encrypted, so no key = no start.
  const missing = ['clientId', 'clientSecret', 'gatewayUrl', 'abhaBaseUrl', 'cmId', 'callbackEncKey'].filter((k) => !abdmConfig[k]);
  if (missing.length) {
    throw new Error(`ABDM_ENV=${env} but ABDM config is missing: ${missing.join(', ')}`);
  }
}

export default abdmConfig;
