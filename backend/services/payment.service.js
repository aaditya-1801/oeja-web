import Razorpay from 'razorpay';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import logger from '../utils/logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname  = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '../../backend-.env') });

const { RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET } = {
  RAZORPAY_KEY_ID:    process.env.RAZORPAY_KEY_ID,
  RAZORPAY_KEY_SECRET: process.env.RAZORPAY_KEY_SECRET,
};

// ── Startup validation ────────────────────────────────────────────────────────
// Previously a missing key caused a bare `throw new Error(...)` at module-load
// time. If nothing catches the import, Node exits with an opaque stack trace.
// We now log the error clearly before throwing, so the cause is immediately
// obvious in startup logs.
if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
  logger.error('FATAL: Razorpay credentials are missing. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in .env.', {
    RAZORPAY_KEY_ID:    RAZORPAY_KEY_ID    ? '✓ set' : '✗ missing',
    RAZORPAY_KEY_SECRET: RAZORPAY_KEY_SECRET ? '✓ set' : '✗ missing',
  });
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