import rateLimit from 'express-rate-limit';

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

export const authRateLimit = rateLimit({
	windowMs: 15 * 60 * 1000,
	max: 10,
	message: { message: 'Too many authentication attempts, please try again after 15 minutes' },
});
