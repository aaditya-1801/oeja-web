import crypto from 'node:crypto';
import mongoose from 'mongoose';
import Patient from '../../../models/Patient.js';
import User from '../../../models/User.js';
import { AuthAudit, RefreshToken } from './models.js';
import { AuthError } from './otp.store.js';
import { opaqueToken, sha256, signAccess } from './crypto.js';
import { registrationStatus } from '../../../services/registrationReview.service.js';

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
const allowed = async user => {
  if (!user?.isActive || (await registrationStatus(user)) !== 'Approved') {
    throw new AuthError(401, 'AUTH_INVALID', 'Authentication failed');
  }
};
export const safeUser = user => ({
  _id: user._id, firstName: user.firstName, lastName: user.lastName,
  email: user.email, phone: user.phone, role: user.role, status: user.status,
});

async function createFamily(user, deviceInfo, session, mfa = true) {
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
    deviceInfo, mfa, verifiedEmail: user.email, expiresAt, familyCreatedAt: new Date(),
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

  async email(userId, email, passwordVersion, deviceInfo) {
    const result = await transaction(async session => {
      const user = await User.findById(userId).session(session);
      await allowed(user);
      if (user.email !== email || !user.password || sha256(user.password) !== passwordVersion || user.authMethod === 'phone') {
        throw new AuthError(401, 'AUTH_INVALID', 'Authentication failed');
      }
      return { user, ...await createFamily(user, deviceInfo, session) };
    });
    return { ...result, accessToken: signAccess(result.user, true) };
  }

  async google(identity, deviceInfo, profile) {
    await User.init();
    let result;
    try {
      // Creation needs a real transaction. An incomplete account never becomes visible to other sign-in methods.
      result = await mongoose.connection.transaction(async session => {
        let user;
        if (identity.userId) {
          user = await User.findById(identity.userId).select('+googleSubject').session(session);
          if (!user || user.role !== (identity.role || 'Patient') || user.email !== identity.email || user.authMethod === 'phone' ||
              (user.googleSubject && user.googleSubject !== identity.sub)) {
            throw new AuthError(401, 'AUTH_INVALID', 'Authentication failed');
          }
          await allowed(user);
          const hasProfile = user.role !== 'Patient' || await Patient.exists({ user: user._id }).session(session);
          if (!hasProfile && !profile) return null;
          if (!hasProfile) {
            const { dateOfBirth, ...fields } = profile;
            await User.updateOne({ _id: user._id }, { $set: fields }, { session });
            await Patient.create([{ user: user._id, dateOfBirth }], { session });
            user.set(fields);
          }
          if (!user.googleSubject) {
            await User.updateOne({ _id: user._id }, { $set: { googleSubject: identity.sub } }, { session });
          }
        } else {
          if (!profile || await User.exists({ email: identity.email }).session(session)) {
            throw new AuthError(409, 'GOOGLE_LINK_REQUIRED', 'Start Google sign-in again to continue.');
          }
          const { dateOfBirth, ...fields } = profile;
          [user] = await User.create([{ ...fields, email: identity.email, role: 'Patient', authMethod: 'google', googleSubject: identity.sub }], { session });
          await Patient.create([{ user: user._id, dateOfBirth }], { session });
          await allowed(user);
        }
        return { user, ...await createFamily(user, deviceInfo, session, user.role !== 'Patient') };
      });
    } catch (error) {
      if (error?.code === 11000) throw new AuthError(409, 'GOOGLE_LINK_REQUIRED', 'Start Google sign-in again to continue.');
      throw error;
    }
    return result && { ...result, accessToken: signAccess(result.user, result.user.role !== 'Patient') };
  }

  async refresh(token) {
    const tokenHash = sha256(token);
    const hint = await RefreshToken.findOne({ tokenHash }).select('userId').lean();
    if (!hint) throw new AuthError(401, 'REFRESH_INVALID', 'Invalid refresh token');
    const result = await transaction(async session => {
      const user = await User.findOneAndUpdate({ _id: hint.userId }, { $inc: { authSessionSerial: 1 } }, { new: true, session });
      const current = await RefreshToken.findOne({ tokenHash }).session(session);
      if (!current || current.expiresAt <= new Date() || !current.verifiedEmail || current.verifiedEmail !== user?.email || user.authMethod === 'phone' || (current.mfa === false && user.role !== 'Patient')) return { invalid: true };
      // Commit the revocation and audit before returning the HTTP 401. Throwing
      // here would abort the transaction and undo the security response.
      if (current.state !== 'active') {
        await RefreshToken.updateMany({ userId: hint.userId }, { $set: { state: 'revoked' } }, { session });
        await AuthAudit.create([{ event: 'TOKEN_REUSED', userId: hint.userId, familyId: current.familyId }], { session });
        return { reused: true };
      }
      await allowed(user);
      current.state = 'rotated';
      await current.save({ session });
      const refreshToken = opaqueToken();
      await RefreshToken.create([{
        tokenHash: sha256(refreshToken), familyId: current.familyId, userId: current.userId,
        deviceInfo: current.deviceInfo, mfa: current.mfa, verifiedEmail: current.verifiedEmail, familyCreatedAt: current.familyCreatedAt,
        // Absolute family lifetime: retain all replay tombstones until expiry.
        expiresAt: current.expiresAt,
      }], { session });
      return { user, refreshToken, expiresAt: current.expiresAt, mfa: current.mfa };
    });
    if (result.reused) throw new AuthError(401, 'TOKEN_REUSED', 'Session revoked');
    if (result.invalid) throw new AuthError(401, 'REFRESH_INVALID', 'Invalid refresh token');
    return { ...result, accessToken: signAccess(result.user, result.mfa !== false) };
  }
}
