import { OAuth2Client } from 'google-auth-library';
import { normalizeEmail } from './emailVerification.js';
import { AuthError, LIMIT_LUA } from './otp.store.js';
import { OPAQUE_TOKEN, opaqueToken, sha256 } from './crypto.js';

const verifier = new OAuth2Client();
const ticketKey = value => 'auth:google:verified-profile:' + sha256(value);
const invalid = () => new AuthError(401, 'GOOGLE_INVALID', 'Google sign-in could not be verified. Please try again.');

// One client ID, or several separated by commas (for example the Android app's web client and the website's client).
function configuredAudience() {
  const ids = (process.env.GOOGLE_OAUTH_CLIENT_ID || '').split(',').map(id => id.trim()).filter(Boolean);
  return ids.length > 1 ? ids : ids[0];
}

export async function verifyGoogleIdentity(idToken, verify = values => verifier.verifyIdToken(values)) {
  const audience = configuredAudience();
  if (!audience) throw new AuthError(503, 'GOOGLE_UNAVAILABLE', 'Google sign-in is unavailable in this environment.');
  if (typeof idToken !== 'string' || !idToken || idToken.length > 8192) throw invalid();
  let payload;
  try {
    payload = (await verify({ idToken, audience })).getPayload();
  } catch {
    throw invalid();
  }
  const email = normalizeEmail(payload?.email);
  if (!email || payload.email_verified !== true || typeof payload.sub !== 'string' || !payload.sub || payload.sub.length > 255) throw invalid();
  const name = value => typeof value === 'string' ? value.trim().slice(0, 80) : '';
  return {
    sub: payload.sub, email, firstName: name(payload.given_name), lastName: name(payload.family_name),
  };
}

export async function googleRateLimit(redis, ip) {
  const permitted = await redis.eval(LIMIT_LUA, 1, 'auth:google:ip:' + sha256(ip || 'unknown'), 30);
  if (!permitted) throw new AuthError(429, 'GOOGLE_RATE_LIMITED', 'Too many Google sign-in attempts. Try again later.');
}

export async function saveGoogleTicket(redis, identity) {
  const token = opaqueToken();
  await redis.set(ticketKey(token), JSON.stringify(identity), 'EX', 900);
  return token;
}

export async function readGoogleTicket(redis, token) {
  if (typeof token !== 'string' || !OPAQUE_TOKEN.test(token)) return null;
  return JSON.parse(await redis.get(ticketKey(token)));
}

export function removeGoogleTicket(redis, token) {
  return redis.del(ticketKey(token));
}

export function validateGoogleProfile(input = {}) {
  const clean = value => typeof value === 'string' ? value.trim() : '';
  const firstName = clean(input.firstName), lastName = clean(input.lastName);
  const phone = clean(input.phone);
  const gender = input.gender;
  const dob = clean(input.dateOfBirth);
  const dateOfBirth = /^\d{4}-\d{2}-\d{2}$/.test(dob) ? new Date(dob + 'T00:00:00Z') : null;
  if (!firstName || !lastName || firstName.length > 80 || lastName.length > 80 ||
      !/^\+[1-9]\d{6,14}$/.test(phone) || !['Male', 'Female', 'Other', 'Prefer not to say'].includes(gender) ||
      !dateOfBirth || !Number.isFinite(+dateOfBirth) || dateOfBirth.toISOString().slice(0, 10) !== dob ||
      dateOfBirth > new Date() || dateOfBirth.getUTCFullYear() < new Date().getUTCFullYear() - 120) {
    throw new AuthError(400, 'VALIDATION_ERROR', 'Enter valid names, phone number, date of birth and gender.');
  }
  return { firstName, lastName, phone, gender, dateOfBirth };
}
