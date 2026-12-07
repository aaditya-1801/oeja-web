import express from 'express';
import bcrypt from 'bcryptjs';
import User from '../../../models/User.js';
import { AuthError, FAIL_LUA, LIMIT_LUA } from './otp.store.js';
import { RefreshToken } from './models.js';
import { OPAQUE_TOKEN, OTP, PHONE, STAFF_ROLES, opaqueToken, sha256 } from './crypto.js';
import { safeUser } from './session.service.js';
import { canonicalPhone } from './phone.js';
import { EXPO_PUSH_TOKEN, updateVolunteerPushDevice } from '../../../services/volunteerPushDevices.service.js';

const PATIENT_ROLES = new Set(['Patient']);
const deviceInfo = req => ({ userAgent: String(req.get('user-agent') || '').slice(0, 512), ip: req.ip });
const validate = (condition, message) => { if (!condition) throw new AuthError(400, 'VALIDATION_ERROR', message); };
const validPhone = phone => typeof phone === 'string' && PHONE.test(phone);
const cookieOptions = () => ({ httpOnly: true, secure: process.env.APP_ENV === 'production', sameSite: 'lax', path: '/api/auth/phone' });

export function readRefreshCookie(header) {
  if (typeof header !== 'string') return null;
  const values = header.split(';').map(value => value.trim()).filter(value => value.startsWith('refreshToken='));
  if (values.length !== 1) return null;
  const token = values[0].slice('refreshToken='.length);
  return OPAQUE_TOKEN.test(token) ? token : null;
}

export function createAuthRouter({ redis, otpStore, sessions, sms, dummyPasswordHash }) {
  const router = express.Router();
  const latestDevOtpFor = (phone) => {
    if (process.env.NODE_ENV === 'production' || process.env.APP_ENV === 'production') return undefined;
    if (!sms || sms.driver !== 'console' || typeof sms.getDevInbox !== 'function') return undefined;
    const entries = sms.getDevInbox().filter(entry => entry.phone === phone);
    return entries.length ? entries[entries.length - 1].otp : undefined;
  };
  const run = handler => async (req, res, next) => {
    try {
      // Apply only to the new endpoints. Existing access-token validation never
      // consults Redis, and the legacy email/password route stays separate.
      if (redis.status !== 'ready') throw new AuthError(503, 'AUTH_UNAVAILABLE', 'Authentication temporarily unavailable');
      try { await redis.ping(); } catch (error) { res.status(503); throw error; }
      await handler(req, res);
    } catch (error) { next(error); }
  };
  const respondSession = (res, result) => {
    res.cookie('refreshToken', result.refreshToken, {
      ...cookieOptions(), maxAge: Math.max(0, result.expiresAt.getTime() - Date.now()),
    });
    res.status(200).json({ success: true, user: safeUser(result.user),
      ...(result.patient ? { patient: result.patient } : {}), accessToken: result.accessToken });
  };

  router.post('/otp/send', run(async (req, res) => {
    const phone = req.body?.phone;
    validate(validPhone(phone), 'phone must be an E.164 string');
    // Deliberately no user lookup: identical send behavior for known, unknown
    // and staff phones. A patient code can never authenticate a staff account.
    await otpStore.send(phone, req.ip);
    const devOtp = latestDevOtpFor(phone);
    res.status(200).json({
      success: true,
      message: 'If valid, OTP sent successfully',
      ...(devOtp ? { devOtp } : {}),
    });
  }));

  router.post('/otp/verify', run(async (req, res) => {
    const { phone, otp } = req.body || {};
    validate(validPhone(phone) && typeof otp === 'string' && OTP.test(otp), 'A valid phone and six-digit otp string are required');
    await otpStore.verify(phone, otp);
    respondSession(res, await sessions.patient(phone, deviceInfo(req)));
  }));

  router.post('/refresh', run(async (req, res) => {
    if (req.get('X-Requested-With') !== 'XMLHttpRequest') throw new AuthError(403, 'CSRF_REQUIRED', 'X-Requested-With: XMLHttpRequest is required');
    const token = readRefreshCookie(req.headers.cookie);
    if (!token) throw new AuthError(401, 'REFRESH_INVALID', 'Invalid refresh token');
    respondSession(res, await sessions.refresh(token));
  }));

  router.post('/logout', run(async (req, res) => {
    if (req.get('X-Requested-With') !== 'XMLHttpRequest') throw new AuthError(403, 'CSRF_REQUIRED', 'X-Requested-With: XMLHttpRequest is required');
    const token = readRefreshCookie(req.headers.cookie);
    if (token) await sessions.logout(token);
    res.clearCookie('refreshToken', cookieOptions());
    res.sendStatus(204);
  }));

  router.put('/volunteer/push-device', run(async (req, res) => {
    if (req.get('X-Requested-With') !== 'XMLHttpRequest') throw new AuthError(403, 'CSRF_REQUIRED', 'X-Requested-With: XMLHttpRequest is required');
    const refreshToken = readRefreshCookie(req.headers.cookie);
    if (!refreshToken) throw new AuthError(401, 'REFRESH_INVALID', 'Sign in again to manage phone alerts');
    const { expoToken } = req.body || {};
    validate(expoToken === null || (typeof expoToken === 'string' && EXPO_PUSH_TOKEN.test(expoToken)), 'Invalid Expo push token');
    const allowed = await redis.eval(LIMIT_LUA, 2, `volunteer:push:session:${sha256(refreshToken)}`, `volunteer:push:ip:${req.ip}`, 30, 120);
    if (!allowed) throw new AuthError(429, 'PUSH_RATE_LIMITED', 'Too many phone alert settings updates');
    await updateVolunteerPushDevice(refreshToken, expoToken);
    res.sendStatus(204);
  }));

  /**
   * Two-factor sign-in: password first (answers with a challenge token and sends an SMS code), then the code.
   * Staff and patients use the same flow with separate routes, rate-limit keys and challenge keys, so a
   * challenge issued for one cannot be redeemed at the other.
   */
  const challengeLogin = ({ roles, limitKey, challengeKey, canonical }) => run(async (req, res) => {
    const { email, password } = req.body || {};
    validate(typeof email === 'string' && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) &&
      typeof password === 'string' && password.length > 0 && Buffer.byteLength(password, 'utf8') <= 72,
    'A valid email and password are required');
    const normalizedEmail = email.toLowerCase().trim();
    // Only FAILED password checks count (10 per email, 30 per IP per hour). A correct password clears the email
    // counter, so the "try again in about an hour" block appears only after 10 failures in a row.
    const emailKey = `${limitKey}:email:${sha256(normalizedEmail)}`;
    const ipKey = `${limitKey}:ip:${req.ip}`;
    const [emailFails, ipFails] = await Promise.all([redis.get(emailKey), redis.get(ipKey)]);
    if (Number(emailFails || 0) >= 10 || Number(ipFails || 0) >= 30) throw new AuthError(429, 'STAFF_RATE_LIMITED', 'Too many login attempts');
    const user = await User.findOne({ email: normalizedEmail });
    const passwordMatches = await bcrypt.compare(password, user?.password || dummyPasswordHash);
    if (!passwordMatches || !user) {
      await redis.eval(FAIL_LUA, 2, emailKey, ipKey);
      throw new AuthError(401, 'AUTH_INVALID', 'Invalid email or password');
    }
    await redis.del(emailKey); // correct password: the failure count starts again from 0
    if (!roles.has(user.role) || !user.isActive || user.status !== 'Approved') {
      throw new AuthError(401, 'AUTH_INVALID', 'Invalid email or password');
    }
    const challengeToken = opaqueToken();
    const challengeHash = sha256(challengeToken);
    const phone = canonical(user.phone);
    await redis.set(`${challengeKey}:${challengeHash}`, JSON.stringify({ userId: String(user._id), phone }), 'EX', 300);
    await otpStore.send(phone, req.ip, 'staff', challengeHash);
    const devOtp = latestDevOtpFor(phone);
    res.status(200).json({
      success: true,
      challengeToken,
      expiresIn: 300,
      ...(devOtp ? { devOtp } : {}),
    });
  });

  const challengeVerify = ({ roles, challengeKey }) => run(async (req, res) => {
    const { challengeToken, otp } = req.body || {};
    validate(typeof challengeToken === 'string' && OPAQUE_TOKEN.test(challengeToken) && typeof otp === 'string' && OTP.test(otp),
      'A valid challengeToken and six-digit otp string are required');
    const challengeHash = sha256(challengeToken);
    const key = `${challengeKey}:${challengeHash}`;
    const data = await redis.get(key);
    if (!data) throw new AuthError(400, 'OTP_INVALID', 'OTP expired or invalid');
    const { userId, phone } = JSON.parse(data);
    await otpStore.verify(phone, otp, 'staff', challengeHash);
    await redis.del(key);
    respondSession(res, await sessions.staff(userId, phone, deviceInfo(req), roles));
  });

  router.post('/staff/login', challengeLogin({ roles: STAFF_ROLES, limitKey: 'staff:login', challengeKey: 'staff:challenge', canonical: canonicalPhone }));
  router.post('/staff/otp', challengeVerify({ roles: STAFF_ROLES, challengeKey: 'staff:challenge' }));

  // Patients: the mobile app signs patients in through these two routes so the SMS code is required.
  // A patient without a usable phone number gets 400 PHONE_UNAVAILABLE instead of a server error.
  const patientPhone = phone => {
    try { return canonicalPhone(phone); } catch { throw new AuthError(400, 'PHONE_UNAVAILABLE', 'No verified mobile number is on this account'); }
  };
  router.post('/patient/login', challengeLogin({ roles: PATIENT_ROLES, limitKey: 'patient:login', challengeKey: 'patient:challenge', canonical: patientPhone }));
  router.post('/patient/otp', challengeVerify({ roles: PATIENT_ROLES, challengeKey: 'patient:challenge' }));

  /**
   * Forgot password (every role). The answer never says whether the email has an account: a code is sent only when it does,
   * and send failures (cooldown, quota, SMS errors) for a real account are swallowed so they cannot reveal it either.
   * The code goes to the mobile number registered on the account. Resetting also revokes every cookie session.
   */
  const emailOk = email => typeof email === 'string' && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const resetGeneration = email => sha256(`reset:${email}`);

  router.post('/password/forgot', run(async (req, res) => {
    const { email } = req.body || {};
    validate(emailOk(email), 'A valid email is required');
    const normalizedEmail = email.toLowerCase().trim();
    const permitted = await redis.eval(LIMIT_LUA, 2, `reset:forgot:email:${sha256(normalizedEmail)}`, `reset:forgot:ip:${req.ip}`, 5, 30);
    if (!permitted) throw new AuthError(429, 'RESET_RATE_LIMITED', 'Too many password reset requests');
    const user = await User.findOne({ email: normalizedEmail });
    if (user && user.isActive && user.authMethod !== 'phone') {
      try {
        const phone = canonicalPhone(user.phone);
        await otpStore.send(phone, req.ip, 'reset', resetGeneration(normalizedEmail));
      } catch (error) {
        req.log?.warn?.('Password reset code not sent', { code: error?.code });
      }
    }
    res.status(200).json({ success: true, message: 'If an account exists for this email, a code has been sent to its registered mobile number.' });
  }));

  router.post('/password/reset', run(async (req, res) => {
    const { email, otp, newPassword } = req.body || {};
    validate(emailOk(email) && typeof otp === 'string' && OTP.test(otp) &&
      typeof newPassword === 'string' && newPassword.length >= 8 && Buffer.byteLength(newPassword, 'utf8') <= 72,
    'A valid email, six-digit otp string and a new password of 8 to 72 bytes are required');
    const normalizedEmail = email.toLowerCase().trim();
    const permitted = await redis.eval(LIMIT_LUA, 2, `reset:submit:email:${sha256(normalizedEmail)}`, `reset:submit:ip:${req.ip}`, 10, 30);
    if (!permitted) throw new AuthError(429, 'RESET_RATE_LIMITED', 'Too many password reset attempts');
    const user = await User.findOne({ email: normalizedEmail });
    // An unknown account gets the same answer as a wrong code.
    if (!user || !user.isActive || user.authMethod === 'phone') throw new AuthError(400, 'OTP_INVALID', 'OTP expired or invalid');
    let phone;
    try { phone = canonicalPhone(user.phone); } catch { throw new AuthError(400, 'OTP_INVALID', 'OTP expired or invalid'); }
    await otpStore.verify(phone, otp, 'reset', resetGeneration(normalizedEmail));
    user.password = newPassword; // hashed by the model's pre-save hook
    user.authSessionSerial = (user.authSessionSerial || 0) + 1;
    await user.save();
    await RefreshToken.updateMany({ userId: user._id }, { $set: { state: 'revoked' } });
    res.clearCookie('refreshToken', cookieOptions());
    res.status(200).json({ success: true, message: 'Password updated. Please sign in with your new password.' });
  }));

  router.use((error, req, res, next) => {
    if (!(error instanceof AuthError)) return next(error);
    if (req.path === '/refresh' && error.status === 401) res.clearCookie('refreshToken', cookieOptions());
    if (error.retryAfter > 0) res.set('Retry-After', String(Math.ceil(error.retryAfter / 1000)));
    res.status(error.status).json({ success: false, code: error.code, message: error.message,
      ...(error.retryAfter !== undefined ? { retryAfter: error.retryAfter } : {}) });
  });
  return router;
}
