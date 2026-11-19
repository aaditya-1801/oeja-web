import jwt from 'jsonwebtoken';
import User from '../../../models/User.js';
import GuestUser from '../../../models/GuestUser.js';
import Patient from '../../../models/Patient.js';
import { STAFF_ROLES, verifyAccess } from './crypto.js';
import { AuthError } from './otp.store.js';

export function authenticateClaims(token) {
    // The untrusted issuer only selects a verifier; each path still verifies a signature with a fixed algorithm and its own configured key.
    const modern = jwt.decode(token)?.iss === 'oeja-auth';

    const decoded = modern ? verifyAccess(token) : jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });

    // Validate primitive claims before they can reach a database query.
    const id = modern ? decoded.sub : decoded.id;

    if (typeof id !== 'string' || !/^[a-f0-9]{24}$/i.test(id))
        throw new AuthError(401, 'AUTH_INVALID', 'Invalid subject');

    return { userId: id, role: decoded.role, mfa: decoded.mfa === true, isModern: modern };
}

export async function loadActor(auth) {
    // Recheck the boundary even when this helper is called without authenticate.
    const { userId: id, role, mfa, isModern: modern } = auth;

    if (typeof id !== 'string' || !/^[a-f0-9]{24}$/i.test(id))
        throw new AuthError(401, 'AUTH_INVALID', 'Invalid subject');

    if (!modern && role === 'guest') {
        // Never hydrate OTP hashes into the request context.
        const guest = await GuestUser.findById(id).select('-otp -otpExpiresAt');
        if (!guest || !guest.isVerified) throw new AuthError(401, 'AUTH_INVALID', 'Invalid guest session');
        return { user: null, patient: null, guest, isGuest: true };
    }

    // Exclude the password hash and enforce current database account state.
    const user = await User.findById(id).select('-password');

    if (!user || !user.isActive || user.status !== 'Approved' ||
        (modern && user.role !== role) ||
        (STAFF_ROLES.has(user.role) && (!modern || mfa !== true))) {
        throw new AuthError(401, 'AUTH_INVALID', 'Authentication failed');
    }
    // Registration creates a self profile; missing profiles must fail closed.
    const patient = await Patient.findOne({ user: user._id });

    if (user.role === 'Patient' && !patient) throw new AuthError(401, 'AUTH_INVALID', 'Patient profile missing');
    return { user, patient: patient || null, guest: null, isGuest: false };
}

export async function attachActorFromToken(token) {
    // Both middleware paths share verification and hydration invariants.
    return loadActor(authenticateClaims(token));
}

export const isAuthenticationError = error => error instanceof AuthError || error instanceof jwt.JsonWebTokenError;
