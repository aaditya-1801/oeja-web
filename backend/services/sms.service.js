// SMS Service — currently mocked for development
// To go live, replace the sendSms function body with your provider's SDK call
// Providers to consider: MSG91 (recommended for India), Twilio
import logger from '../utils/logger.js';

export const sendSms = async (phone, message) => {
  // MOCK: logs to debug (no-op in production log level) instead of sending a real SMS.
  // Replace this entire function body with your actual SMS provider SDK call when going live.
  logger.debug('[SMS MOCK] Simulated SMS send', { phone, messagePreview: message.slice(0, 60) });
  return { success: true, mocked: true };
};