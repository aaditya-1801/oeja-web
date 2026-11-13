import Razorpay from 'razorpay';
import dotenv from 'dotenv';
import logger from '../utils/logger.js';

// Load environment variables if they haven't already been loaded.
dotenv.config();

const {
  RAZORPAY_KEY_ID,
  RAZORPAY_KEY_SECRET,
} = process.env;

// Check whether Razorpay credentials are available.
export const isRazorpayConfigured = Boolean(
  RAZORPAY_KEY_ID && RAZORPAY_KEY_SECRET
);

if (!isRazorpayConfigured && process.env.NODE_ENV === 'production') {
  logger.error('FATAL: Razorpay credentials are missing in production. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in .env.');
  throw new Error('Razorpay config error: set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in .env');
}

// Detect mock mode.
export const isRazorpayMock =
  process.env.RAZORPAY_MOCK === 'true' ||
  RAZORPAY_KEY_ID?.includes('placeholder') ||
  RAZORPAY_KEY_SECRET?.includes('placeholder') ||
  false;

// Initialize Razorpay only when credentials are available.
export const razorpayInstance = isRazorpayConfigured
  ? new Razorpay({
      key_id: RAZORPAY_KEY_ID,
      key_secret: RAZORPAY_KEY_SECRET,
    })
  : null;

// Log configuration status.
if (!isRazorpayConfigured) {
  logger.warn(
    'Razorpay is not configured. Payment functionality is unavailable.'
  );
} else if (isRazorpayMock) {
  logger.warn(
    'Razorpay is running in MOCK mode. No real payments will be processed.'
  );
} else {
  logger.info('Razorpay initialized successfully.');
}
