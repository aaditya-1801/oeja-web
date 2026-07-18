export const TOTAL_STEPS = 5;
export const OTP_LENGTH = 6;
export const CONSULTATION_FEE = 100;
export const PAYMENT_TEST_MODE = import.meta.env.VITE_ASKDOC_PAYMENT_TEST_MODE === 'true';

export const STEP_LABELS = [
  'Your Details',
  'OTP Verification',
  'Payment',
  'Choose Doctor',
  'Confirmation',
];

export const normalizePhone = (value) => value.replace(/\D/g, '').slice(0, 10);

export const extractError = (error, fallback) =>
  error?.response?.data?.message || error?.message || fallback;
