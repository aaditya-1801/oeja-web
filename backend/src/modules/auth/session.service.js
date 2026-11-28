import crypto from 'node:crypto';
import mongoose from 'mongoose';
import User from '../../../models/User.js';
import Patient from '../../../models/Patient.js';
import { RefreshToken } from './models.js';
import AuditLog from '../../../models/AuditLog.js';
import { AuthError } from './otp.store.js';
import { opaqueToken, sha256, signAccess, STAFF_ROLES } from './crypto.js';
import { generateUniqueOejaId } from './utils/oejaId.generator.js';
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
  async password(userId, deviceInfo) {
    const result = await transaction(async session => {
      const user = await User.findById(userId).session(session);
      allowed(user, false);
      if (user.role !== 'Patient') throw new AuthError(401, 'AUTH_INVALID');
      return { user, ...await createFamily(user, deviceInfo, false, session) };
    });
    return { ...result, accessToken: signAccess(result.user) };
  }

  async devices(userId) {
    return RefreshToken.find({ userId, state: 'active', expiresAt: { $gt: new Date() } })
      .select('familyId deviceInfo familyCreatedAt expiresAt -_id').sort({ familyCreatedAt: -1 }).lean();
  }

  async logoutAll(userId) {
    await transaction(async session => {
      const user = await User.findOneAndUpdate({ _id: userId }, { $inc: { authSessionSerial: 1 } }, { new: true, session });
      allowed(user, true);
      await RefreshToken.updateMany({ userId }, { $set: { state: 'revoked' } }, { session });
      await AuditLog.create([{ action: 'LOGOUT_ALL', performedBy: userId, details: 'All refresh families revoked' }], { session });
    });
  }

  async logout(token) {
    const current = await RefreshToken.findOne({ tokenHash: sha256(token) }).select('userId familyId').lean();
    if (!current) return;
    await transaction(async session => {
      await User.updateOne({ _id: current.userId }, { $inc: { authSessionSerial: 1 } }, { session });
      await RefreshToken.updateMany({ userId: current.userId, familyId: current.familyId }, { $set: { state: 'revoked' } }, { session });
      await AuditLog.create([{ action: 'LOGOUT', performedBy: current.userId, details: JSON.stringify({ familyId: current.familyId }) }], { session });
    });
  }

  async patient(phone, deviceInfo) {
    // Normalize before identity lookup so OTP and password accounts converge.
    phone = canonicalPhone(phone);
    // A concurrent insert can lose a unique-index race (phone, user or OejaID).
    // Retry the entire aborted transaction, never a write inside a failed one.
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const result = await transaction(async session => {
          let user = await User.findOne({ $or: [{ authPhone: phone }, { phone }] }).session(session);
          if (user && user.role !== 'Patient') throw new AuthError(401, 'AUTH_INVALID', 'Authentication failed');
          if (!user) [user] = await User.create([{ phone, role: 'Patient', authMethod: 'phone' }], { session });
          allowed(user, false);
          // Serialize provisioning with refresh/issuance before reading profile.
          await User.updateOne({ _id: user._id }, { $inc: { authSessionSerial: 1 } }, { session });
          let patient = await Patient.findOne({ user: user._id }).session(session);
          if (!patient) {
            [patient] = await Patient.create([{ user: user._id, oejaId: await generateUniqueOejaId(session) }], { session });
          } else if (!patient.oejaId) {
            patient.oejaId = await generateUniqueOejaId(session);
            await patient.save({ session });
          }
          return { user, patient, ...await createFamily(user, deviceInfo, false, session) };
        });
        return { ...result, accessToken: signAccess(result.user) };
      } catch (error) {
        const retryable = error.code === 11000 && ['phone', 'authPhone', 'oejaId', 'user'].some(key => error.keyPattern?.[key]);
        if (!retryable || attempt === 4) throw error;
      }
    }
  }

  async staff(userId, phone, deviceInfo) {
    const result = await transaction(async session => {
      const user = await User.findById(userId).session(session);
      allowed(user, true);
      if (!STAFF_ROLES.has(user.role) || canonicalPhone(user.phone) !== phone) throw new AuthError(401, 'AUTH_INVALID', 'Authentication failed');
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
        await AuditLog.create([{ action: 'TOKEN_REUSED', performedBy: hint.userId, details: JSON.stringify({ familyId: current.familyId }) }], { session });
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
