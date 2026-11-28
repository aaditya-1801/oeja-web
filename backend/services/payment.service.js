import Razorpay from 'razorpay';
import dotenv from 'dotenv';
import logger from '../utils/logger.js';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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
