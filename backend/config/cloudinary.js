import { v2 as cloudinary } from 'cloudinary';
import dotenv from 'dotenv';
import logger from '../utils/logger.js';

dotenv.config({ path: '../backend-.env' });

// ── Startup validation ────────────────────────────────────────────────────────
// Cloudinary will silently accept an empty config and fail only when an upload
// is attempted, producing a confusing "Must supply api_key" error at upload time.
// Catching the misconfiguration here makes the root cause obvious on startup.
const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env;

if (!CLOUDINARY_CLOUD_NAME || !CLOUDINARY_API_KEY || !CLOUDINARY_API_SECRET) {
  logger.warn('Cloudinary credentials are not fully configured. File upload features will fail.', {
    CLOUDINARY_CLOUD_NAME: CLOUDINARY_CLOUD_NAME ? '✓ set' : '✗ missing',
    CLOUDINARY_API_KEY:    CLOUDINARY_API_KEY    ? '✓ set' : '✗ missing',
    CLOUDINARY_API_SECRET: CLOUDINARY_API_SECRET  ? '✓ set' : '✗ missing',
  });
}

cloudinary.config({
  cloud_name: CLOUDINARY_CLOUD_NAME,
  api_key:    CLOUDINARY_API_KEY,
  api_secret: CLOUDINARY_API_SECRET,
});

export default cloudinary;