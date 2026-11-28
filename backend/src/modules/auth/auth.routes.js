import express from 'express';
import { attachActorFromToken, isAuthenticationError } from './access.js';
import bcrypt from 'bcryptjs';
import User from '../../../models/User.js';
import { AuthError, LIMIT_LUA } from './otp.store.js';
import { OPAQUE_TOKEN, OTP, PHONE, STAFF_ROLES, opaqueToken, sha256 } from './crypto.js';
import { safeUser } from './session.service.js';
import { canonicalPhone } from './phone.js';

const deviceInfo = req => ({
    userAgent: String(req.get('user-agent') || '')
        .slice(0, 512),
    ip: req.ip
});

const validate = (condition, message) => {
    if (!condition)
        throw new AuthError(400, 'VALIDATION_ERROR', message);
};

const validPhone = phone => typeof phone === 'string' && PHONE.test(phone);
const cookieOptions = () => ({ httpOnly: true, secure: process.env.APP_ENV === 'production', sameSite: 'lax', path: '/api/auth/phone' });

export function readRefreshCookie(header) {
    if (typeof header !== 'string')
        return null;

    const values = header.split(';').map(value => value.trim())
        .filter(value => value.startsWith('refreshToken='));


    if (values.length !== 1)
        return null;

    const token = values[0].slice('refreshToken='.length);
    return OPAQUE_TOKEN.test(token) ? token : null;
}

export function createAuthRouter({ redis, otpStore, sessions, dummyPasswordHash }) {
    const router = express.Router();
    // MongoDB-only session management still propagates async errors normally.
    const runWithoutRedis = handler => async (req, res, next) => {
        try { await handler(req, res); } catch (error) { next(error); }
    };
    const run = handler => async (req, res, next) => {
        try {
            // Apply only to the new endpoints. Existing access-token validation never
            // consults Redis, and the legacy email/password route stays separate.
            if (redis.status !== 'ready')
                throw new AuthError(503, 'AUTH_UNAVAILABLE', 'Authentication temporarily unavailable');

            try {
                await redis.ping();
            } catch (error) {
                res.status(503); throw error;
            }
            await handler(req, res);
        } catch (error) {
            next(error);
        }
    };
    const respondSession = (res, result) => {
        res.cookie(
            'refreshToken',
            result.refreshToken,
            {
                ...cookieOptions(),
                maxAge: Math.max(0, result.expiresAt.getTime() - Date.now()),
            }
        );
        res.status(200).json({
            success: true,
            user: safeUser(result.user),
            ...(result.patient ? { patient: result.patient } : {}),
            accessToken: result.accessToken
        });
    };

    const actorId = async req => {
        const match = /^Bearer (\S+)$/.exec(req.get('Authorization') || '');

        if (!match)
            throw new AuthError(401, 'AUTH_INVALID', 'Authentication required');

        try {
            const actor = await attachActorFromToken(match[1]);
            if (!actor.user)
                throw new AuthError(401, 'AUTH_INVALID');

            return actor.user._id;
        } catch (error) {
            if (isAuthenticationError(error))
                throw new AuthError(401, 'AUTH_INVALID', 'Authentication failed');

            throw error;
        }
    };

    router.get('/devices', runWithoutRedis(async (req, res) => {
        res.set('Cache-Control', 'no-store');
        res.json({
            success: true,
            devices: await sessions.devices(await actorId(req))
        });
    }));

    router.post('/logout-all', runWithoutRedis(async (req, res) => {
        if (req.get('X-Requested-With') !== 'XMLHttpRequest')
            throw new AuthError(403, 'CSRF_REQUIRED');

        await sessions.logoutAll(await actorId(req));

        res.clearCookie('refreshToken', cookieOptions());
        res.sendStatus(204);
    }));

    router.post('/otp/send', run(async (req, res) => {
        const phone = req.body?.phone;

        validate(validPhone(phone), 'phone must be an E.164 string');
        // Deliberately no user lookup: identical send behavior for known, unknown
        // and staff phones. A patient code can never authenticate a staff account.
        await otpStore.send(phone, req.ip);

        res.status(200).json({
            success: true,
            message: 'If valid, OTP sent successfully'
        });
    }));

    router.post('/otp/verify', run(async (req, res) => {
        const { phone, otp } = req.body || {};

        validate(validPhone(phone) && typeof otp === 'string' && OTP.test(otp), 'A valid phone and six-digit otp string are required');

        await otpStore.verify(phone, otp);
        respondSession(
            res,
            await sessions.patient(phone, deviceInfo(req))
        );
    }));

    router.post('/refresh', run(async (req, res) => {
        if (req.get('X-Requested-With') !== 'XMLHttpRequest')
            throw new AuthError(403, 'CSRF_REQUIRED', 'X-Requested-With: XMLHttpRequest is required');

        const token = readRefreshCookie(req.headers.cookie);

        if (!token)
            throw new AuthError(401, 'REFRESH_INVALID', 'Invalid refresh token');

        respondSession(res, await sessions.refresh(token));
    }));

    router.post('/logout', run(async (req, res) => {
        if (req.get('X-Requested-With') !== 'XMLHttpRequest')
            throw new AuthError(403, 'CSRF_REQUIRED', 'X-Requested-With: XMLHttpRequest is required');

        const token = readRefreshCookie(req.headers.cookie);
        if (token)
            await sessions.logout(token);

        res.clearCookie('refreshToken', cookieOptions());
        res.sendStatus(204);
    }));

    router.post('/staff/login', run(async (req, res) => {
        const { email, password } = req.body || {};

        validate(typeof email === 'string' && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) &&
            typeof password === 'string' && password.length > 0 && Buffer.byteLength(password, 'utf8') <= 72,
            'A valid email and password are required');


        const normalizedEmail = email.toLowerCase().trim();
        // Limits apply before bcrypt, including unknown and non-staff accounts.

        const permitted = await redis.eval(LIMIT_LUA, 2, `staff:login:email:${sha256(normalizedEmail)}`,
            `staff:login:ip:${req.ip}`, 10, 30);

        if (!permitted)
            throw new AuthError(429, 'STAFF_RATE_LIMITED', 'Too many login attempts');

        const user = await User.findOne({ email: normalizedEmail });
        const passwordMatches = await bcrypt.compare(password, user?.password || dummyPasswordHash);

        if (!passwordMatches || !user || !STAFF_ROLES.has(user.role) || !user.isActive || user.status !== 'Approved') {
            throw new AuthError(401, 'AUTH_INVALID', 'Invalid email or password');
        }
        const challengeToken = opaqueToken();
        const challengeHash = sha256(challengeToken);
        const phone = canonicalPhone(user.phone);

        await redis.set(
            `staff:challenge:${challengeHash}`,
            JSON.stringify({ userId: String(user._id), phone }),
            'EX', 300
        );
        await otpStore.send(phone, req.ip, 'staff', challengeHash);

        res.status(200).json({
            success: true,
            challengeToken,
            expiresIn: 300
        });
    }));

    router.post('/staff/otp', run(async (req, res) => {
        const { challengeToken, otp } = req.body || {};
        
        validate(typeof challengeToken === 'string' && OPAQUE_TOKEN.test(challengeToken) && typeof otp === 'string' && OTP.test(otp),
            'A valid challengeToken and six-digit otp string are required');

        const challengeHash = sha256(challengeToken);
        const key = `staff:challenge:${challengeHash}`;
        const data = await redis.get(key);

        if (!data) 
            throw new AuthError(400, 'OTP_INVALID', 'OTP expired or invalid');

        const { userId, phone } = JSON.parse(data);
        await otpStore.verify(phone, otp, 'staff', challengeHash);
        await redis.del(key);
        respondSession(res, await sessions.staff(userId, phone, deviceInfo(req)));
    }));

    router.use((error, req, res, next) => {
        if (!(error instanceof AuthError)) 
            return next(error);

        if (req.path === '/refresh' && error.status === 401) 
            res.clearCookie('refreshToken', cookieOptions());

        if (error.retryAfter > 0) 
            res.set('Retry-After', String(Math.ceil(error.retryAfter / 1000)));

        res.status(error.status).json({
            success: false, 
            code: error.code, 
            message: error.message,
            ...(error.retryAfter !== undefined ? { retryAfter: error.retryAfter } : {})
        });
    });
    return router;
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

  router.post('/staff/login', run(async (req, res) => {
    const { email, password } = req.body || {};
    validate(typeof email === 'string' && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) &&
      typeof password === 'string' && password.length > 0 && Buffer.byteLength(password, 'utf8') <= 72,
    'A valid email and password are required');
    const normalizedEmail = email.toLowerCase().trim();
    // Limits apply before bcrypt, including unknown and non-staff accounts.
    const permitted = await redis.eval(LIMIT_LUA, 2, `staff:login:email:${sha256(normalizedEmail)}`,
      `staff:login:ip:${req.ip}`, 10, 30);
    if (!permitted) throw new AuthError(429, 'STAFF_RATE_LIMITED', 'Too many login attempts');
    const user = await User.findOne({ email: normalizedEmail });
    const passwordMatches = await bcrypt.compare(password, user?.password || dummyPasswordHash);
    if (!passwordMatches || !user || !STAFF_ROLES.has(user.role) || !user.isActive || user.status !== 'Approved') {
      throw new AuthError(401, 'AUTH_INVALID', 'Invalid email or password');
    }
    const challengeToken = opaqueToken();
    const challengeHash = sha256(challengeToken);
    const phone = canonicalPhone(user.phone);
    await redis.set(`staff:challenge:${challengeHash}`, JSON.stringify({ userId: String(user._id), phone }), 'EX', 300);
    await otpStore.send(phone, req.ip, 'staff', challengeHash);
    const devOtp = latestDevOtpFor(phone);
    res.status(200).json({
      success: true,
      challengeToken,
      expiresIn: 300,
      ...(devOtp ? { devOtp } : {}),
    });
  }));

  router.post('/staff/otp', run(async (req, res) => {
    const { challengeToken, otp } = req.body || {};
    validate(typeof challengeToken === 'string' && OPAQUE_TOKEN.test(challengeToken) && typeof otp === 'string' && OTP.test(otp),
      'A valid challengeToken and six-digit otp string are required');
    const challengeHash = sha256(challengeToken);
    const key = `staff:challenge:${challengeHash}`;
    const data = await redis.get(key);
    if (!data) throw new AuthError(400, 'OTP_INVALID', 'OTP expired or invalid');
    const { userId, phone } = JSON.parse(data);
    await otpStore.verify(phone, otp, 'staff', challengeHash);
    await redis.del(key);
    respondSession(res, await sessions.staff(userId, phone, deviceInfo(req)));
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
