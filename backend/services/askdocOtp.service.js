import { OtpStore } from '../src/modules/auth/otp.store.js';
import { sendEmailCode } from '../src/modules/auth/emailVerification.js';

export const ASKDOC_OTP_TTL_MS = 300_000;
export const ASKDOC_OTP_COOLDOWN_MS = 30_000;
export const ASKDOC_EMAIL_SCOPE = 'email-askdoc-guest';

export const isAskDocDevelopment = (env = process.env) =>
  env.NODE_ENV === 'development' && env.APP_ENV === 'development';

export const isAskDocPreview = (env = process.env) =>
  env.ASKDOC_PREVIEW_MODE === 'true' || (isAskDocDevelopment(env) && env.ASKDOC_PREVIEW_MODE !== 'false');

export function createAskDocOtpStore(redis, secret) {
  return new OtpStore(redis, { sendOtp: sendEmailCode }, secret);
}
