import logger from '../utils/logger.js';

export const notFound = (req, res, next) => {
  const error = new Error(`Not Found - ${req.originalUrl}`);
  res.status(404);
  next(error);
};

/**
 * Global Express error handler.
 *
 * IMPORTANT: Express identifies a function as an error handler by its arity
 * (exactly 4 parameters). Do not remove the `next` parameter even if unused.
 */
export const errorHandler = (err, req, res, next) => { // eslint-disable-line no-unused-vars
  const statusCode = res.statusCode === 200 ? 500 : res.statusCode;

  logger.error('Unhandled request error', {
    requestId: req.headers['x-request-id'] || undefined,
    method: req.method,
    url: req.originalUrl,
    statusCode,
    userId: req.user?._id?.toString() || req.guest?._id?.toString() || 'unauthenticated',
    error: err,
  });

  const isProd = process.env.NODE_ENV === 'production';

  res.status(statusCode).json({
    // In production: return a safe generic message. In development: the real message.
    message: isProd ? 'Internal Server Error' : err.message,
    // Stack is only included in development to aid local debugging.
    stack: isProd ? undefined : err.stack,
  });
};