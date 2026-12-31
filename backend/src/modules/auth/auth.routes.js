import express from 'express';
import bcrypt from 'bcryptjs';
import User from '../../../models/User.js';
import logger from '../../../utils/logger.js';
import { AuthError, FAIL_LUA, LIMIT_LUA } from './otp.store.js';
import { RefreshToken } from './models.js';
import { OPAQUE_TOKEN, OTP, opaqueToken, sha256 } from './crypto.js';
import { googleRateLimit, readGoogleTicket, removeGoogleTicket, saveGoogleTicket, validateGoogleProfile, verifyGoogleIdentity } from './google.service.js';
import { safeUser } from './session.service.js';
import { normalizeEmail, registrationKinds, registrationProofKey } from './emailVerification.js';
import { registrationStatus, reviewPendingMessage, reviewRejectedMessage } from '../../../services/registrationReview.service.js';
import { EXPO_PUSH_TOKEN, updateVolunteerPushDevice } from '../../../services/volunteerPushDevices.service.js';

const CODE_TTL_SECONDS = 300;
const REGISTRATION_PROOF_TTL_SECONDS = 600;
const deviceInfo = req => ({ userAgent: String(req.get('user-agent') || '').slice(0, 512), ip: req.ip });
const validate = (condition, message) => { if (!condition) throw new AuthError(400, 'VALIDATION_ERROR', message); };
const cookieOptions = () => ({ httpOnly: true, secure: process.env.APP_ENV === 'production', sameSite: 'lax', path: '/api/auth/phone' });

export function readRefreshCookie(header) {
  if (typeof header !== 'string') return null;
  const values = header.split(';').map(value => value.trim()).filter(value => value.startsWith('refreshToken='));
  if (values.length !== 1) return null;
  const token = values[0].slice('refreshToken='.length);
  return OPAQUE_TOKEN.test(token) ? token : null;
}

export function createAuthRouter({ redis, emailOtpStore, sessions, dummyPasswordHash, verifyGoogle = verifyGoogleIdentity }) {
  const router = express.Router();
  const run = handler => async (req, res, next) => {
    try {
      if (redis.status !== 'ready') throw new AuthError(503, 'AUTH_UNAVAILABLE', 'Authentication temporarily unavailable');
      try { await redis.ping(); } catch (error) { res.status(503); throw error; }
      await handler(req, res);
    } catch (error) { next(error); }
  };
  const respondSession = (res, result) => {
    res.cookie('refreshToken', result.refreshToken, {
      ...cookieOptions(), maxAge: Math.max(0, result.expiresAt.getTime() - Date.now()),
    });
    res.status(200).json({ success: true, user: safeUser(result.user), accessToken: result.accessToken });
  };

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

  async function startEmailCode(req, res, scope, email, context) {
    const challengeToken = opaqueToken();
    const challengeHash = sha256(challengeToken);
    await emailOtpStore.send(email, req.ip, scope, challengeHash);
    await redis.set(`${scope}:challenge:${challengeHash}`, JSON.stringify({ email, ...context }), 'EX', CODE_TTL_SECONDS);
    res.set('Cache-Control', 'no-store').json({ challengeToken, expiresIn: CODE_TTL_SECONDS });
  }

  async function verifyEmailCode(body, scope) {
    const { challengeToken, otp } = body ?? {};
    validate(typeof challengeToken === 'string' && OPAQUE_TOKEN.test(challengeToken) && typeof otp === 'string' && OTP.test(otp),
      'Enter a valid six-digit verification code.');
    const challengeHash = sha256(challengeToken);
    const key = `${scope}:challenge:${challengeHash}`;
    const challenge = JSON.parse(await redis.get(key));
    if (!challenge) throw new AuthError(400, 'OTP_INVALID', 'That code is incorrect or has expired.');
    await emailOtpStore.verify(challenge.email, otp, scope, challengeHash);
    await redis.del(key);
    return challenge;
  }

  router.post('/email/registration', run(async (req, res) => {
    const email = normalizeEmail(req.body?.email);
    const kind = req.body?.kind;
    validate(email && registrationKinds.has(kind), 'A valid email and registration type are required.');
    await startEmailCode(req, res, 'email-registration', email, { kind });
  }));

  router.post('/email/registration/verify', run(async (req, res) => {
    const { email, kind } = await verifyEmailCode(req.body, 'email-registration');
    const verificationToken = opaqueToken();
    await redis.set(registrationProofKey(verificationToken), JSON.stringify({ email, kind }), 'EX', REGISTRATION_PROOF_TTL_SECONDS);
    res.set('Cache-Control', 'no-store').json({ verificationToken });
  }));

  router.post('/email/login', run(async (req, res) => {
    const email = normalizeEmail(req.body?.email);
    const password = req.body?.password;
    validate(email && typeof password === 'string' && password.length > 0 && password.length <= 128,
      'A valid email and password are required.');
    const emailKey = `email:login:failed:email:${sha256(email)}`;
    const ipKey = `email:login:failed:ip:${req.ip}`;
    const [emailFails, ipFails] = await Promise.all([redis.get(emailKey), redis.get(ipKey)]);
    if (Number(emailFails) >= 10 || Number(ipFails) >= 30) {
      throw new AuthError(429, 'STAFF_RATE_LIMITED', 'Too many login attempts');
    }
    const user = await User.findOne({ email });
    const passwordMatches = await bcrypt.compare(password, user?.password || dummyPasswordHash);
    if (!passwordMatches || !user?.password || !user.isActive || user.authMethod === 'phone') {
      await redis.eval(FAIL_LUA, 2, emailKey, ipKey);
      if (!user) throw new AuthError(401, 'EMAIL_NOT_REGISTERED', 'Please create an account before signing in.');
      throw new AuthError(401, 'AUTH_INVALID', 'Invalid email or password');
    }
    await redis.del(emailKey);
    const status = await registrationStatus(user);
    if (status === 'Rejected') throw new AuthError(403, 'APPLICATION_REJECTED', reviewRejectedMessage);
    if (status !== 'Approved') throw new AuthError(403, 'APPLICATION_PENDING', reviewPendingMessage);
    await startEmailCode(req, res, 'email-login', email, { userId: String(user._id), passwordVersion: sha256(user.password) });
  }));

  router.post('/email/login/verify', run(async (req, res) => {
    const { userId, email, passwordVersion } = await verifyEmailCode(req.body, 'email-login');
    res.set('Cache-Control', 'no-store');
    respondSession(res, await sessions.email(userId, email, passwordVersion, deviceInfo(req)));
  }));

  const googleScope = 'email-google-sign-in';
  const googleHeaders = req => {
    if (req.get('X-Requested-With') !== 'XMLHttpRequest') throw new AuthError(403, 'CSRF_REQUIRED', 'Sign-in request is invalid.');
  };

  router.post('/google', run(async (req, res) => {
    googleHeaders(req);
    await googleRateLimit(redis, req.ip);
    const identity = await verifyGoogle(req.body?.idToken);
    const linked = await User.findOne({ googleSubject: identity.sub }).select('_id role email authMethod isActive status +googleSubject');
    const existing = linked || await User.findOne({ email: identity.email }).select('_id role email authMethod isActive status +googleSubject');
    if (existing && (existing.authMethod === 'phone' || !existing.isActive ||
        existing.email !== identity.email ||
        (existing.googleSubject && existing.googleSubject !== identity.sub))) {
      throw new AuthError(403, 'GOOGLE_ACCOUNT_UNAVAILABLE', 'Use your existing sign-in method for this account.');
    }
    if (existing?.status === 'Rejected') throw new AuthError(403, 'APPLICATION_REJECTED', reviewRejectedMessage);
    if (existing && existing.status !== 'Approved') throw new AuthError(403, 'APPLICATION_PENDING', reviewPendingMessage);
    await startEmailCode(req, res, googleScope, identity.email, {
      identity: { ...identity, role: existing?.role, userId: existing ? String(existing._id) : undefined },
    });
  }));

  router.post('/google/verify', run(async (req, res) => {
    googleHeaders(req);
    res.set('Cache-Control', 'no-store');
    const { identity } = await verifyEmailCode(req.body, googleScope);
    if (identity.userId) {
      const result = await sessions.google(identity, deviceInfo(req));
      if (result) return respondSession(res, result);
    }
    const onboardingToken = await saveGoogleTicket(redis, identity);
    res.json({ step: 'profile', newAccount: !identity.userId, onboardingToken, email: identity.email, firstName: identity.firstName, lastName: identity.lastName });
  }));

  router.post('/google/registration-proof', run(async (req, res) => {
    googleHeaders(req);
    const { onboardingToken, kind } = req.body || {};
    validate(['doctor', 'partner', 'helper'].includes(kind), 'Choose a registration type.');
    const identity = await readGoogleTicket(redis, onboardingToken);
    if (!identity || identity.userId) throw new AuthError(401, 'GOOGLE_SETUP_EXPIRED', 'Profile setup has expired. Continue with Google again.');
    const verificationToken = opaqueToken();
    await redis.set(registrationProofKey(verificationToken), JSON.stringify({
      email: identity.email, googleSubject: identity.sub, kind,
    }), 'EX', REGISTRATION_PROOF_TTL_SECONDS);
    res.set('Cache-Control', 'no-store').json({ verificationToken });
  }));

  router.post('/google/complete-profile', run(async (req, res) => {
    googleHeaders(req);
    await googleRateLimit(redis, req.ip);
    res.set('Cache-Control', 'no-store');
    const token = req.body?.onboardingToken;
    const identity = await readGoogleTicket(redis, token);
    if (!identity) throw new AuthError(401, 'GOOGLE_SETUP_EXPIRED', 'Profile setup has expired. Continue with Google again.');
    const result = await sessions.google(identity, deviceInfo(req), validateGoogleProfile(req.body));
    await removeGoogleTicket(redis, token).catch(() => {});
    respondSession(res, result);
  }));

  router.post(['/staff/login', '/staff/otp', '/patient/login', '/patient/otp'], (_req, res) => {
    res.status(410).json({ code: 'EMAIL_LOGIN_REQUIRED', message: 'Update the app to sign in with an email verification code.' });
  });

  // Scope recovery to the registered mailbox and invalidate outstanding codes when the password changes.
  const resetScope = 'email-password-reset';
  const resetGeneration = user => sha256(`reset:${user._id}:${user.password}`);

  router.post('/password/forgot', run(async (req, res) => {
    const normalizedEmail = normalizeEmail(req.body?.email);
    validate(normalizedEmail, 'A valid email is required');
    const permitted = await redis.eval(LIMIT_LUA, 2, `reset:forgot:email:${sha256(normalizedEmail)}`, `reset:forgot:ip:${req.ip}`, 5, 30);
    if (!permitted) throw new AuthError(429, 'RESET_RATE_LIMITED', 'Too many password reset requests');
    const user = await User.findOne({ email: normalizedEmail });
    if (user?.isActive && user.password && user.authMethod !== 'phone') {
      // Keep the generic response independent of SMTP delivery time and outcome.
      void emailOtpStore.send(user.email, req.ip, resetScope, resetGeneration(user)).catch(error => {
        if (error?.code === 'EMAIL_DELIVERY_FAILED' || !error?.code) {
          logger.warn('Password reset code not sent', { code: error?.code });
        }
      });
    }
    res.set('Cache-Control', 'no-store').json({ success: true, message: 'If an account exists for this email, a password reset code was sent to that address.' });
  }));

  router.post('/password/reset', run(async (req, res) => {
    const { email, otp, newPassword } = req.body || {};
    const normalizedEmail = normalizeEmail(email);
    validate(normalizedEmail && typeof otp === 'string' && OTP.test(otp) &&
      typeof newPassword === 'string' && newPassword.length >= 8 && Buffer.byteLength(newPassword, 'utf8') <= 72,
    'A valid email, six-digit otp string and a new password of 8 to 72 bytes are required');
    const permitted = await redis.eval(LIMIT_LUA, 2, `reset:submit:email:${sha256(normalizedEmail)}`, `reset:submit:ip:${req.ip}`, 10, 30);
    if (!permitted) throw new AuthError(429, 'RESET_RATE_LIMITED', 'Too many password reset attempts');
    const user = await User.findOne({ email: normalizedEmail });
    // An unknown account gets the same answer as a wrong code.
    if (!user?.isActive || !user.password || user.authMethod === 'phone') throw new AuthError(400, 'OTP_INVALID', 'OTP expired or invalid');
    await emailOtpStore.verify(user.email, otp, resetScope, resetGeneration(user));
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
