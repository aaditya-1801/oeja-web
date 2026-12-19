import User from '../models/User.js';
import GuestUser from '../models/GuestUser.js';
import generateToken from '../utils/generateToken.js';
import { AuthError } from '../src/modules/auth/otp.store.js';
import { ASKDOC_OTP_COOLDOWN_MS, ASKDOC_OTP_TTL_MS, isAskDocPreview } from '../services/askdocOtp.service.js';
import {
  askDocActor, askDocCheckoutAvailable, availableAskDocDoctors, cancelCheckout, confirmCheckout,
  getCheckout, startCheckout, verifyCheckoutCallback, startDemoConsultation, latestDemoConsultation,
} from '../services/askdocCheckout.service.js';
import logger from '../utils/logger.js';

const otpTiming = { expiresInMs: ASKDOC_OTP_TTL_MS, resendAfterMs: ASKDOC_OTP_COOLDOWN_MS };
const validId = (value) => typeof value === 'string' && /^[a-f\d]{24}$/i.test(value);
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

const lookupAccount = (phone) => User.exists({ $or: [{ authPhone: phone }, { phone: { $in: [phone, phone.slice(3)] } }] });

export async function initAskDoc(req, res) {
  try {
    const phone = normalize(req.body?.phone);
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!phone || name.length < 2 || name.length > 80) {
      return res.status(400).json({ message: 'Enter your full name and a valid Indian mobile number.' });
    }
    if (await lookupAccount(phone)) {
      return res.json({ isRegistered: true, message: 'Sign in with your existing account to continue.' });
    }
    const guest = await GuestUser.findOne({ phone: { $in: [phone, phone.slice(3)] } }).sort({ createdAt: 1 }) ?? new GuestUser({ phone, name });
    await req.app.locals.askDocOtp.send(phone, req.ip, 'patient', String(guest._id));
    guest.phone = phone;
    guest.pendingAskDocName = name;
    await guest.save();
    return res.json({ isRegistered: false, guestId: guest._id, ...otpTiming, delivery: req.app.locals.askDocOtp.delivery });
  } catch (error) {
    return fail(res, error);
  }
}

async function findGuest(guestId) {
  const guest = validId(guestId) ? await GuestUser.findById(guestId).select("+pendingAskDocName") : null;
  const phone = normalize(guest?.phone);
  if (!guest || !phone) throw new AuthError(404, 'ASKDOC_GUEST_MISSING', 'Guest session not found. Start again.');
  if (await lookupAccount(phone)) throw new AuthError(409, 'ASKDOC_REGISTERED', 'Sign in with your existing account to continue.');
  return { guest, phone };
}

export async function verifyOtp(req, res) {
  try {
    const { guestId, otp } = req.body ?? {};
    if (typeof otp !== 'string' || !/^\d{6}$/.test(otp)) {
      return res.status(400).json({ message: 'Enter the six-digit code.' });
    }
    const { guest, phone } = await findGuest(guestId);
    await req.app.locals.askDocOtp.verify(phone, otp, 'patient', String(guest._id));
    const name = guest.pendingAskDocName || guest.name;
    await GuestUser.updateOne({ _id: guest._id }, {
      $set: { isVerified: true, name }, $unset: { otp: '', otpExpiresAt: '', pendingAskDocName: '' },
    });
    return res.json({
      token: generateToken(guest._id, 'guest'), expiresInMs: 900_000,
      guest: { _id: guest._id, name, phone },
    });
  } catch (error) {
    return fail(res, error);
  }
}

export async function resendOtp(req, res) {
  try {
    const { guest, phone } = await findGuest(req.body?.guestId);
    await req.app.locals.askDocOtp.send(phone, req.ip, 'patient', String(guest._id));
    return res.json({ ...otpTiming, delivery: req.app.locals.askDocOtp.delivery });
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
    if (isAskDocPreview()) return res.json({
      preview: true, available: false, checkout: null, demo: await latestDemoConsultation(actor, req.params.id),
    });
    return res.json({ preview: false, available: askDocCheckoutAvailable(), checkout: await getCheckout(actor, req.params.id) });
  } catch (error) { return fail(res, error); }
};

export const createDemoConsultation = async (req, res) => {
  try {
    return res.json({ demo: await startDemoConsultation(await askDocActor(req), req.body ?? {}) });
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
