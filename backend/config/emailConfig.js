import nodemailer from 'nodemailer';
import dotenv from 'dotenv';
import logger from '../utils/logger.js';

dotenv.config();

// ── Startup validation ────────────────────────────────────────────────────────
// Missing email credentials won't crash the server but will silently fail every
// email send. Log a clear warning at startup so the issue is visible immediately.
if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
  logger.warn('Email credentials (EMAIL_USER / EMAIL_PASS) are not configured. Email notifications will fail silently.', {
    EMAIL_USER: process.env.EMAIL_USER ? '✓ set' : '✗ missing',
    EMAIL_PASS: process.env.EMAIL_PASS ? '✓ set' : '✗ missing',
  });
}

const transporter = nodemailer.createTransport({
  service: 'gmail', // Or your preferred provider
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS, // Use an App Password, not your real password
  },
});

export default transporter;