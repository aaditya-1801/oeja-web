import mongoose from 'mongoose';
import User from '../models/User.js';
import VolunteerPushDevice from '../models/VolunteerPushDevice.js';
import { sha256 } from '../src/modules/auth/crypto.js';
import { RefreshToken } from '../src/modules/auth/models.js';
import { AuthError } from '../src/modules/auth/otp.store.js';

export const EXPO_PUSH_TOKEN = /^(?:Expo|Exponent)PushToken\[[A-Za-z0-9_-]{1,128}\]$/;

export const updateVolunteerPushDevice = async (refreshToken, expoToken) => {
  await mongoose.connection.transaction(async (session) => {
    const refresh = await RefreshToken.findOne({
      tokenHash: sha256(refreshToken), state: 'active', mfa: true, expiresAt: { $gt: new Date() },
    }).session(session);
    if (!refresh?.verifiedEmail) throw new AuthError(401, 'REFRESH_INVALID', 'Sign in again to manage phone alerts');

    const allowed = await User.exists({
      _id: refresh.userId, email: refresh.verifiedEmail, role: 'Volunteer', status: 'Approved', isActive: true,
    }).session(session);
    if (!allowed) throw new AuthError(403, 'VOLUNTEER_REQUIRED', 'Only volunteers can register for dispatch alerts');

    const family = { familyId: refresh.familyId };
    if (expoToken === null) {
      await VolunteerPushDevice.deleteOne(family, { session });
      return;
    }

    if (await VolunteerPushDevice.exists({ ...family, expoToken }).session(session)) return;

    // On a shared phone, only its most recently registered volunteer session gets alerts.
    await VolunteerPushDevice.deleteOne({ expoToken, familyId: { $ne: refresh.familyId } }, { session });
    await VolunteerPushDevice.updateOne(family, {
      $set: { expoToken, userId: refresh.userId, expiresAt: refresh.expiresAt },
      $unset: { receiptId: '', receiptCheckAt: '' },
    }, { upsert: true, session });
  });
};
