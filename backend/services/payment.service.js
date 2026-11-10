import Razorpay from 'razorpay';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import logger from '../utils/logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname  = path.dirname(__filename);



const { RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET } = {
  RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID || 'rzp_test_placeholder',
  RAZORPAY_KEY_SECRET: process.env.RAZORPAY_KEY_SECRET || 'rzp_secret_placeholder',
};

// ── Startup validation ────────────────────────────────────────────────────────
if ((!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) && process.env.NODE_ENV === 'production') {
  logger.error('FATAL: Razorpay credentials are missing in production. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in .env.');
  throw new Error('Razorpay config error: set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in .env');
}

export const razorpayInstance = new Razorpay({
  key_id:     RAZORPAY_KEY_ID,
  key_secret: RAZORPAY_KEY_SECRET,
});

export const isRazorpayMock =
  process.env.RAZORPAY_MOCK === 'true' ||
  RAZORPAY_KEY_ID.includes('placeholder') ||
  RAZORPAY_KEY_SECRET.includes('placeholder');

// Warn clearly that mock mode is active so it is not mistaken for a production payment flow.
if (isRazorpayMock) {
  logger.warn('Razorpay is running in MOCK mode — no real payments will be processed.', {
    reason: process.env.RAZORPAY_MOCK === 'true'
      ? 'RAZORPAY_MOCK=true'
      : 'Placeholder key detected',
  });
}