// SMS Service — currently mocked for development
// To go live, replace the sendSms function body with your provider's SDK call
// Providers to consider: MSG91 (recommended for India), Twilio

export const sendSms = async (phone, message) => {
  // MOCK: just logs to console instead of sending a real SMS
  console.log(`[SMS MOCK] To: ${phone} | Message: ${message}`);
  return { success: true, mocked: true };
};