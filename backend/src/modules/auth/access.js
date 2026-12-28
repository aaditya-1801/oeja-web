import { registrationStatus } from '../../../services/registrationReview.service.js';
import jwt from 'jsonwebtoken';
import User from '../../../models/User.js';
import GuestUser from '../../../models/GuestUser.js';
import { STAFF_ROLES, verifyAccess } from './crypto.js';
import { AuthError } from './otp.store.js';

export async function attachActorFromToken(token) {
  // The untrusted issuer only selects a verifier; each path still verifies a
  // signature with a fixed algorithm and its own configured key.
  const modern = jwt.decode(token)?.iss === 'oeja-auth';
  const decoded = modern ? verifyAccess(token) : jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  const expiresAt = Number.isFinite(decoded.exp) ? decoded.exp * 1000 : null;
  if (!modern && decoded.role === 'guest') {
    const guest = await GuestUser.findById(decoded.id);
    if (!guest || !guest.isVerified) throw new AuthError(401, 'AUTH_INVALID', 'Invalid guest session');
    return { user: null, guest, isGuest: true, expiresAt };
  }
  const id = modern ? decoded.sub : decoded.id;
  if (typeof id !== 'string' || !/^[a-f0-9]{24}$/i.test(id)) throw new AuthError(401, 'AUTH_INVALID', 'Invalid subject');
  const user = await User.findById(id).select('-password');
  if (!user || !user.isActive || (await registrationStatus(user)) !== 'Approved' ||
      (modern && user.role !== decoded.role) ||
      (STAFF_ROLES.has(user.role) && (!modern || decoded.mfa !== true))) {
    throw new AuthError(401, 'AUTH_INVALID', 'Authentication failed');
  }
  return { user, guest: null, isGuest: false, expiresAt };
}

export const isAuthenticationError = error => error instanceof AuthError || error instanceof jwt.JsonWebTokenError;
