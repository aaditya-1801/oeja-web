import jwt from 'jsonwebtoken';

/**
 * Generates a signed JWT for the given user/guest ID.
 *
 * @param {string} id   - MongoDB ObjectId (as string or ObjectId)
 * @param {'user'|'guest'} role - Token role claim
 * @returns {string} Signed JWT
 * @throws {Error} If JWT_SECRET is not configured
 */
const generateToken = (id, role = 'user') => {
  // Guard against a missing JWT_SECRET at call-time. Without this check, jwt.sign
  // would throw a generic "secretOrPrivateKey must have a value" error which gives
  // no indication that a .env configuration issue is the root cause.
  if (!process.env.JWT_SECRET) {
    throw new Error(
      'ConfigurationError: JWT_SECRET is not set. Cannot sign token. Check your .env file.'
    );
  }

  return jwt.sign({ id, role }, process.env.JWT_SECRET, {
    expiresIn: '15m',
  });
};

export const generateRefreshToken = (id, role = 'user') => {
  if (!process.env.JWT_REFRESH_SECRET) {
    throw new Error(
      'ConfigurationError: JWT_REFRESH_SECRET is not set.'
    );
  }
  return jwt.sign({ id, role }, process.env.JWT_REFRESH_SECRET, {
    expiresIn: '30d',
  });
};

export default generateToken;