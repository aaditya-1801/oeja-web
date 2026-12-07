import { AuthError, OtpStore } from '../src/modules/auth/otp.store.js';

export const ASKDOC_OTP_TTL_MS = 300_000;
export const ASKDOC_OTP_COOLDOWN_MS = 30_000;

export const isAskDocDevelopment = (env = process.env) =>
  env.NODE_ENV === 'development' && env.APP_ENV === 'development';

export const isAskDocPreview = (env = process.env) =>
  env.ASKDOC_PREVIEW_MODE === 'true' || (isAskDocDevelopment(env) && env.ASKDOC_PREVIEW_MODE !== 'false');

/** Separate Redis keys prevent an AskDoc code from working at sign-in, or vice versa. */
export function createAskDocOtpStore(redis, sms, secret) {
  const scopedRedis = {
    eval: (script, count, ...args) => redis.eval(script, count,
      ...args.slice(0, count).map(key => `askdoc:${key}`), ...args.slice(count)),
    mget: (...keys) => redis.mget(...keys.map(key => `askdoc:${key}`)),
  };
  const delivery = isAskDocDevelopment() && sms.driver === 'console' ? 'development_log' : 'sms';
  const store = new OtpStore(scopedRedis, {
    async sendOtp(phone, otp) {
      if (delivery === 'development_log') {
        console.info(`[AskDoc development] Verification code: ${otp}`);
        return;
      }
      if (sms.driver !== 'msg91') throw new AuthError(503, 'ASKDOC_SMS_UNAVAILABLE', 'AskDoc SMS delivery isn’t configured.');
      await sms.sendOtp(phone, otp);
    },
  }, secret);
  return Object.assign(store, { delivery });
}
