import Razorpay from 'razorpay';
import dotenv from 'dotenv';
import logger from '../utils/logger.js';
// This service can be imported before server.js reaches its dotenv.config()
// call. Load the backend-local environment here before deciding whether a
// provider client can be constructed.
dotenv.config();

export const hasRazorpayCredentials = (env = process.env) => {
  const keyId = env.RAZORPAY_KEY_ID?.trim();
  const keySecret = env.RAZORPAY_KEY_SECRET?.trim();
  return Boolean(
    keyId && keySecret
    && /^rzp_(test|live)_/.test(keyId)
    && !/placeholder|mock/i.test(`${keyId} ${keySecret}`)
    && !isRazorpayMock(env)
  );
};

export const isRazorpayMock = (env = process.env) => env.RAZORPAY_MOCK === 'true'
  || /placeholder|mock/i.test(`${env.RAZORPAY_KEY_ID || ''} ${env.RAZORPAY_KEY_SECRET || ''}`);

export const createRazorpayClient = (env = process.env, RazorpayConstructor = Razorpay) => {
  if (!hasRazorpayCredentials(env)) return null;
  return new RazorpayConstructor({ key_id: env.RAZORPAY_KEY_ID.trim(), key_secret: env.RAZORPAY_KEY_SECRET.trim() });
};

export const razorpayInstance = createRazorpayClient();
export const isRazorpayConfigured = Boolean(razorpayInstance);

if (!isRazorpayConfigured) logger.warn('Razorpay is not configured. Payment functionality is unavailable.');
else logger.info('Razorpay client configured.');
