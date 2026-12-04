import rateLimit, { ipKeyGenerator } from 'express-rate-limit';

export const emergencyTriggerRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 3,
  message: { message: 'Too many emergency requests in a short time. Please wait and retry.' },
});

export const emergencyActionRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  message: { message: 'Too many emergency actions in a short time. Please wait and retry.' },
});

export const getAuthRateLimitKey = (req) => {
  const email = req.body?.email || req.body?.contactEmail;
  const ipKey = ipKeyGenerator(req.ip);
  return email ? `${ipKey}_${email.toLowerCase()}` : ipKey;
};

export const createAuthRateLimit = ({ max = process.env.NODE_ENV === 'development' ? 100 : 10, windowMs = 15 * 60 * 1000 } = {}) => rateLimit({
  windowMs,
  max,
  message: { message: 'Too many authentication attempts, please try again after 15 minutes' },
  keyGenerator: getAuthRateLimitKey,
  validate: { keyGeneratorIpFallback: false },
  standardHeaders: 'draft-8',
  legacyHeaders: false,
});

export const authRateLimit = createAuthRateLimit();

// Task 7 (M1): ABHA OTP limiters. Mounted after `protect`, so they key on the user ID.
const abhaUserKey = (req) => (req.user?._id ? `user_${req.user._id}` : ipKeyGenerator(req.ip));

export const abhaOtpInitRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === 'development' ? 50 : 5,
  keyGenerator: abhaUserKey,
  validate: { keyGeneratorIpFallback: false },
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { message: 'Too many ABHA OTP requests. Please try again after 15 minutes.', code: 'ABHA_RATE_LIMITED' },
});

export const abhaOtpConfirmRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === 'development' ? 100 : 15,
  keyGenerator: abhaUserKey,
  validate: { keyGeneratorIpFallback: false },
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { message: 'Too many ABHA OTP attempts. Please try again after 15 minutes.', code: 'ABHA_RATE_LIMITED' },
});

// Task 6: public ABDM callback endpoint. Generous (the gateway can burst) but bounded per IP.
export const abdmCallbackRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { message: 'Too many requests.', code: 'ABDM_CALLBACK_RATE_LIMITED' },
});
