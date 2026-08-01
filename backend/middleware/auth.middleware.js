import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import GuestUser from '../models/GuestUser.js';
import logger from '../utils/logger.js';

const attachActorFromToken = async (token) => {
  // jwt.verify throws if the token is expired, malformed, or signature-invalid.
  // The caller (protect / protectOptional) catches these and responds with 401.
  const decoded = jwt.verify(token, process.env.JWT_SECRET);

  if (decoded.role === 'guest') {
    const guest = await GuestUser.findById(decoded.id);
    if (!guest || !guest.isVerified) {
      throw new Error('Not authorized, guest session invalid');
    }
    return {
      user: null,
      guest,
      isGuest: true,
    };
  }

  const user = await User.findById(decoded.id).select('-password');
  if (!user) {
    throw new Error('Not authorized, user not found');
  }
  if (user.status === 'Rejected') {
    throw new Error('Not authorized, account rejected');
  }
  if (user.status === 'Pending') {
    throw new Error('Not authorized, account pending approval');
  }

  // Doctors and Partners must be approved by Admin before they can use the API.
  // This is the backend counterpart to the frontend PrivateRoute approval guard.
  if (
    (user.role === 'Doctor' || user.role === 'Partner') &&
    user.status !== 'Approved'
  ) {
    throw new Error(`Account is ${user.status}. Access is restricted until Admin approval is granted.`);
  }

  return {
    user,
    guest: null,
    isGuest: false,
  };
};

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
      // Token failures are security events, not server errors — log as warn, not error.
      // Include the specific JWT error name (TokenExpiredError, JsonWebTokenError, etc.)
      // so security monitoring can distinguish between expired tokens and forged ones.
      logger.warn('Authentication failed — token rejected', {
        errorName: error.name,
        message:   error.message,
        path:      req.originalUrl,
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
    // Log the failure so invalid tokens on optional routes are visible in
    // security logs — previously these were silently swallowed.
    logger.warn('Optional authentication failed — continuing as unauthenticated', {
      errorName: error.name,
      message:   error.message,
      path:      req.originalUrl,
    });
    req.user = null;
    req.guest = null;
    req.isGuest = false;
    return next();
  }
};