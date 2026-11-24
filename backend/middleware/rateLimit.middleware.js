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
