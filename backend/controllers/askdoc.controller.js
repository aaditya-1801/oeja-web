import { OPAQUE_TOKEN, opaqueToken } from '../src/modules/auth/crypto.js';
import { normalizeEmail } from '../src/modules/auth/emailVerification.js';
import User from '../models/User.js';
import GuestUser from '../models/GuestUser.js';
import generateToken from '../utils/generateToken.js';
import { AuthError } from '../src/modules/auth/otp.store.js';
import { ASKDOC_EMAIL_SCOPE, ASKDOC_OTP_COOLDOWN_MS, ASKDOC_OTP_TTL_MS, isAskDocPreview } from '../services/askdocOtp.service.js';
import {
  askDocActor, askDocCheckoutAvailable, availableAskDocDoctors, cancelCheckout, confirmCheckout,
  getCheckout, startCheckout, verifyCheckoutCallback, startDemoConsultation, latestDemoConsultation,
} from '../services/askdocCheckout.service.js';
import logger from '../utils/logger.js';

const otpTiming = { expiresInMs: ASKDOC_OTP_TTL_MS, resendAfterMs: ASKDOC_OTP_COOLDOWN_MS };
const normalize = (value) => {
  if (typeof value !== 'string') return '';
  if (/^[6-9]\d{9}$/.test(value)) return `+91${value}`;
  return /^\+91[6-9]\d{9}$/.test(value) ? value : '';
};

function fail(res, error) {
  if (error instanceof AuthError) {
    if (error.retryAfter) res.set('Retry-After', String(Math.ceil(error.retryAfter / 1000)));
    return res.status(error.status).json({
      code: error.code, message: error.code === 'OTP_COOLDOWN' ? 'Please wait before requesting another code.' : error.message,
      ...(error.retryAfter ? { retryAfter: error.retryAfter } : {}),
    });
  }
  logger.warn('AskDoc request failed', { errorName: error?.name });
  return res.status(503).json({ code: 'ASKDOC_TEMPORARILY_UNAVAILABLE', message: 'AskDoc is temporarily unavailable. Please try again.' });
}

const lookupAccount = (email) => User.exists({ email });
const challengeKey = (challengeId) => `askdoc:guest-challenge:${challengeId}`;
const CHALLENGE_TTL_SECONDS = 900;

async function findChallenge(req) {
  const challengeId = req.body?.guestId;
  const raw = typeof challengeId === 'string' && OPAQUE_TOKEN.test(challengeId)
    ? await req.app.locals.authRedis.get(challengeKey(challengeId)) : null;
  if (!raw) throw new AuthError(404, 'ASKDOC_GUEST_MISSING', 'Guest session not found. Start again.');
  const contact = JSON.parse(raw);
  if (await lookupAccount(contact.email)) throw new AuthError(409, 'ASKDOC_REGISTERED', 'Sign in with your existing account to continue.');
  return { challengeId, contact };
}

export async function initAskDoc(req, res) {
  try {
    const phone = normalize(req.body?.phone);
    const email = normalizeEmail(req.body?.email);
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!phone || !email || name.length < 2 || name.length > 80) {
      return res.status(400).json({ message: 'Enter your full name, a valid mobile number and email address.' });
    }
    if (await lookupAccount(email)) {
      return res.json({ isRegistered: true, message: 'Sign in with your existing account to continue.' });
    }
    const challengeId = opaqueToken();
    const contact = { name, phone, email };
    await req.app.locals.askDocOtp.send(email, req.ip, ASKDOC_EMAIL_SCOPE, challengeId);
    await req.app.locals.authRedis.set(challengeKey(challengeId), JSON.stringify(contact), 'EX', CHALLENGE_TTL_SECONDS);
    return res.json({ isRegistered: false, guestId: challengeId, ...otpTiming, delivery: 'email' });
  } catch (error) {
    return fail(res, error);
  }
}

export async function verifyOtp(req, res) {
  try {
    const { otp } = req.body ?? {};
    if (typeof otp !== 'string' || !/^\d{6}$/.test(otp)) {
      return res.status(400).json({ message: 'Enter the six-digit code.' });
    }
    const { challengeId, contact } = await findChallenge(req);
    await req.app.locals.askDocOtp.verify(contact.email, otp, ASKDOC_EMAIL_SCOPE, challengeId);
    // A verified email can recover only records previously bound to that email.
    const fields = { $set: { ...contact, isVerified: true } };
    await GuestUser.init();
    let guest;
    try {
      guest = await GuestUser.findOneAndUpdate({ email: contact.email }, fields, { upsert: true, new: true, runValidators: true });
    } catch (error) {
      if (error.code !== 11000) throw error;
      guest = await GuestUser.findOneAndUpdate({ email: contact.email }, fields, { new: true, runValidators: true });
      if (!guest) throw error;
    }
    await req.app.locals.authRedis.del(challengeKey(challengeId));
    return res.json({
      token: generateToken(guest._id, 'guest'), expiresInMs: 900_000,
      guest: { _id: guest._id, ...contact },
    });
  } catch (error) {
    return fail(res, error);
  }
}

export async function resendOtp(req, res) {
  try {
    const { challengeId, contact } = await findChallenge(req);
    await req.app.locals.askDocOtp.send(contact.email, req.ip, ASKDOC_EMAIL_SCOPE, challengeId);
    await req.app.locals.authRedis.set(challengeKey(challengeId), JSON.stringify(contact), 'EX', CHALLENGE_TTL_SECONDS);
    return res.json({ ...otpTiming, delivery: 'email' });
  } catch (error) {
    return fail(res, error);
  }
}

export function requireAskDocUser(req, res, next) {
  if (req.isGuest || req.user?.role === 'Patient') return next();
  return res.status(403).json({ message: 'AskDoc is available to patients and verified guests.' });
}

export const readAvailableDoctors = async (req, res) => {
  try { return res.json({ doctors: await availableAskDocDoctors() }); }
  catch (error) { return fail(res, error); }
};

export const readCheckout = async (req, res) => {
  try {
    const actor = await askDocActor(req);
    res.set('Cache-Control', 'no-store');
    if (isAskDocPreview()) return res.json({
      preview: true, available: false, checkout: null, demo: await latestDemoConsultation(actor, req.params.id),
    });
    return res.json({ preview: false, available: askDocCheckoutAvailable(), checkout: await getCheckout(actor, req.params.id) });
  } catch (error) { return fail(res, error); }
};

export const createDemoConsultation = async (req, res) => {
  try {
    const demo = await startDemoConsultation(await askDocActor(req), req.body ?? {});
    return res.set('Cache-Control', 'no-store').json({ demo });
  } catch (error) { return fail(res, error); }
};

export const createCheckout = async (req, res) => {
  try {
    if (isAskDocPreview()) return res.status(409).json({ code: 'ASKDOC_PREVIEW', message: 'AskDoc is in preview. Live payments and video are coming soon.' });
    return res.json({ checkout: await startCheckout(await askDocActor(req), req.body ?? {}) });
  } catch (error) { return fail(res, error); }
};

export const cancelAskDocCheckout = async (req, res) => {
  try {
    if (isAskDocPreview()) return res.status(409).json({ code: 'ASKDOC_PREVIEW', message: 'AskDoc is in preview. Live payments and video are coming soon.' });
    return res.json({ checkout: await cancelCheckout(await askDocActor(req), req.params.id) });
  } catch (error) { return fail(res, error); }
};

export const selectDoctor = async (req, res) => {
  try {
    if (isAskDocPreview()) return res.status(409).json({ code: 'ASKDOC_PREVIEW', message: 'AskDoc is in preview. Live payments and video are coming soon.' });
    return res.json({ checkout: await confirmCheckout(await askDocActor(req), req.body ?? {}) });
  } catch (error) { return fail(res, error); }
};

export const checkoutCallback = async (req, res) => {
  res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  try {
    const verified = await verifyCheckoutCallback(req.query);
    return res.status(verified ? 200 : 400).type('text').send(verified
      ? 'Payment verified. Return to AskDoc to confirm your consultation.'
      : 'Payment could not be verified here. Return to AskDoc to check your payment status.');
  } catch {
    return res.status(503).type('text').send('Return to AskDoc to check your payment status before trying again.');
  }
};
