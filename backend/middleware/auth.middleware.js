import logger from '../utils/logger.js';
import { safeLogPath } from '../utils/requestLogPath.js';
import { attachActorFromToken, isAuthenticationError } from '../src/modules/auth/access.js';

export const protect = async (req, res, next) => {
  let token;

  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    try {
      token = req.headers.authorization.split(' ')[1];
      const actor = await attachActorFromToken(token);
      req.user = actor.user;
      req.guest = actor.guest;
      req.isGuest = actor.isGuest;

      return next();
    } catch (error) {
      if (!isAuthenticationError(error)) return next(error);
      // Token failures are security events, not server errors — log as warn, not error.
      // Include the specific JWT error name (TokenExpiredError, JsonWebTokenError, etc.)
      // so security monitoring can distinguish between expired tokens and forged ones.
      logger.warn('Authentication failed — token rejected', {
        errorName: error.name,
        message:   error.message,
        path:      safeLogPath(req.originalUrl),
        method:    req.method,
      });
      return res.status(401).json({ message: 'Not authorized, token failed' });
    }
  }

  if (!token) {
    return res.status(401).json({ message: 'Not authorized, no token provided' });
  }
};

export const protectOptional = async (req, res, next) => {
  if (!req.headers.authorization || !req.headers.authorization.startsWith('Bearer')) {
    req.user = null;
    req.guest = null;
    req.isGuest = false;
    return next();
  }

  try {
    const token = req.headers.authorization.split(' ')[1];
    const actor = await attachActorFromToken(token);
    req.user = actor.user;
    req.guest = actor.guest;
    req.isGuest = actor.isGuest;
    return next();
  } catch (error) {
    if (!isAuthenticationError(error)) return next(error);
    // Log the failure so invalid tokens on optional routes are visible in
    // security logs — previously these were silently swallowed.
    logger.warn('Optional authentication failed — continuing as unauthenticated', {
      errorName: error.name,
      message:   error.message,
      path:      safeLogPath(req.originalUrl),
    });
    req.user = null;
    req.guest = null;
    req.isGuest = false;
    return next();
  }
};
