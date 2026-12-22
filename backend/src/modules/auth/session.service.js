import crypto from 'node:crypto';
import mongoose from 'mongoose';
import User from '../../../models/User.js';
import { AuthAudit, RefreshToken } from './models.js';
import { AuthError } from './otp.store.js';
import { opaqueToken, sha256, signAccess, STAFF_ROLES } from './crypto.js';
import { canonicalPhone } from './phone.js';

import logger from '../../../utils/logger.js';

export const THIRTY_DAYS = 30 * 24 * 60 * 60 * 1000;
let standaloneFallbackWarned = false;
const isStandaloneTransactionError = (error) =>
  error?.code === 20 ||
  /Transaction numbers are only allowed on a replica set/i.test(String(error?.message || ''));

const transaction = async (callback) => {
  try {
    return await mongoose.connection.transaction(callback, {
      readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, readPreference: 'primary',
    });
  } catch (error) {
    const isProduction = process.env.NODE_ENV === 'production' || process.env.APP_ENV === 'production';
    if (!isProduction && isStandaloneTransactionError(error)) {
      if (!standaloneFallbackWarned) {
        standaloneFallbackWarned = true;
        logger.warn('Standalone MongoDB detected in development — running auth session operation without replica-set transaction.');
      }
      return callback(undefined);
    }
    throw error;
  }
};
const allowed = (user, mfa) => {
  if (!user || !user.isActive || user.status !== 'Approved' || (STAFF_ROLES.has(user.role) && !mfa)) {
    throw new AuthError(401, 'AUTH_INVALID', 'Authentication failed');
  }
};
export const safeUser = user => ({
  _id: user._id, firstName: user.firstName, lastName: user.lastName,
  email: user.email, phone: user.phone, role: user.role, status: user.status,
});

async function createFamily(user, deviceInfo, mfa, session) {
  // Every operation touching a user's sessions writes this same User document
  // first. MongoDB retries write conflicts; a Redis lease cannot safely do this.
  await User.updateOne({ _id: user._id }, { $inc: { authSessionSerial: 1 } }, { session });
  const active = await RefreshToken.find({ userId: user._id, state: 'active', expiresAt: { $gt: new Date() } })
    .sort({ familyCreatedAt: 1, _id: 1 }).session(session);
  const families = [...new Set(active.map(token => token.familyId))];
  const oldest = families.slice(0, Math.max(0, families.length - 4));
  if (oldest.length) await RefreshToken.updateMany({ userId: user._id, familyId: { $in: oldest } }, { $set: { state: 'revoked' } }, { session });
  const refreshToken = opaqueToken();
  const expiresAt = new Date(Date.now() + THIRTY_DAYS);
  await RefreshToken.create([{
    tokenHash: sha256(refreshToken), familyId: crypto.randomUUID(), userId: user._id,
    deviceInfo, mfa, expiresAt, familyCreatedAt: new Date(),
  }], { session });
  return { refreshToken, expiresAt };
}

export class SessionService {
  async logout(token) {
    const current = await RefreshToken.findOne({ tokenHash: sha256(token) }).select('userId familyId').lean();
    if (!current) return;
    await transaction(async session => {
      await User.updateOne({ _id: current.userId }, { $inc: { authSessionSerial: 1 } }, { session });
      await RefreshToken.updateMany({ userId: current.userId, familyId: current.familyId }, { $set: { state: 'revoked' } }, { session });
    });
  }

  /** Session after a verified SMS code (mfa = true). `roles` is STAFF_ROLES for staff, or the patient set for patient 2FA. */
  async staff(userId, phone, deviceInfo, roles = STAFF_ROLES) {
    const result = await transaction(async session => {
      const user = await User.findById(userId).session(session);
      allowed(user, true);
      if (!roles.has(user.role) || canonicalPhone(user.phone) !== phone) throw new AuthError(401, 'AUTH_INVALID', 'Authentication failed');
      return { user, ...await createFamily(user, deviceInfo, true, session) };
    });
    return { ...result, accessToken: signAccess(result.user, true) };
  }

  async refresh(token) {
    const tokenHash = sha256(token);
    const hint = await RefreshToken.findOne({ tokenHash }).select('userId').lean();
    if (!hint) throw new AuthError(401, 'REFRESH_INVALID', 'Invalid refresh token');
    const result = await transaction(async session => {
      const user = await User.findOneAndUpdate({ _id: hint.userId }, { $inc: { authSessionSerial: 1 } }, { new: true, session });
      const current = await RefreshToken.findOne({ tokenHash }).session(session);
      if (!current) return { invalid: true };
      // Commit the revocation and audit before returning the HTTP 401. Throwing
      // here would abort the transaction and undo the security response.
      if (current.state !== 'active') {
        await RefreshToken.updateMany({ userId: hint.userId }, { $set: { state: 'revoked' } }, { session });
        await AuthAudit.create([{ event: 'TOKEN_REUSED', userId: hint.userId, familyId: current.familyId }], { session });
        return { reused: true };
      }
      if (current.expiresAt <= new Date()) return { invalid: true };
      allowed(user, current.mfa);
      current.state = 'rotated';
      await current.save({ session });
      const refreshToken = opaqueToken();
      await RefreshToken.create([{
        tokenHash: sha256(refreshToken), familyId: current.familyId, userId: current.userId,
        deviceInfo: current.deviceInfo, mfa: current.mfa, familyCreatedAt: current.familyCreatedAt,
        // Absolute family lifetime: retain all replay tombstones until expiry.
        expiresAt: current.expiresAt,
      }], { session });
      return { user, refreshToken, expiresAt: current.expiresAt, mfa: current.mfa };
    });
    if (result.reused) throw new AuthError(401, 'TOKEN_REUSED', 'Session revoked');
    if (result.invalid) throw new AuthError(401, 'REFRESH_INVALID', 'Invalid refresh token');
    return { ...result, accessToken: signAccess(result.user, result.mfa) };
  }
}
