const counters = new Map();

const getActorKey = (req) => {
	if (req.user?._id) return `user:${req.user._id.toString()}`;
	if (req.guest?._id) return `guest:${req.guest._id.toString()}`;
	return `ip:${req.ip}`;
};

const createLimiter = ({ windowMs, max, message }) => {
	return (req, res, next) => {
		const actorKey = getActorKey(req);
		const routeKey = `${req.method}:${req.baseUrl}${req.path}`;
		const key = `${actorKey}:${routeKey}`;
		const now = Date.now();

		const existing = counters.get(key);
		if (!existing || now > existing.expiresAt) {
			counters.set(key, {
				count: 1,
				expiresAt: now + windowMs,
			});
			return next();
		}

		existing.count += 1;
		counters.set(key, existing);

		if (existing.count > max) {
			const retryAfterSec = Math.max(1, Math.ceil((existing.expiresAt - now) / 1000));
			return res.status(429).json({
				message,
				retryAfterSeconds: retryAfterSec,
			});
		}

		return next();
	};
};

export const emergencyTriggerRateLimit = createLimiter({
	windowMs: 60 * 1000,
	max: 3,
	message: 'Too many emergency requests in a short time. Please wait and retry.',
});

export const emergencyActionRateLimit = createLimiter({
	windowMs: 60 * 1000,
	max: 30,
	message: 'Too many emergency actions in a short time. Please wait and retry.',
});
