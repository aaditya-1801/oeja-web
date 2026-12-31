import logger from '../utils/logger.js';
import { safeLogPath } from '../utils/requestLogPath.js';

export const validateRequest = (schema) => {
	return (req, res, next) => {
		const { error, value } = schema.validate(req.body, {
			abortEarly: false,
			stripUnknown: true,
		});

		if (error) {
			// Log validation failures at debug level — useful during development
			// and API integration testing, but suppressed in production to avoid
			// filling logs with expected user-input errors.
			logger.debug('Request validation failed', {
				path:   safeLogPath(req.originalUrl),
				method: req.method,
				errors: error.details.map((d) => ({ field: d.path.join('.'), message: d.message })),
			});

			return res.status(400).json({
				message: 'Validation failed',
				errors: error.details.map((detail) => ({
					field: detail.path.join('.'),
					message: detail.message,
				})),
			});
		}

		req.body = value;
		return next();
	};
};
