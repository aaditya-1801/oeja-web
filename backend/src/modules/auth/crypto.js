import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';

export const STAFF_ROLES = new Set(['Admin', 'Doctor', 'Partner', 'Volunteer']);
export const PHONE = /^\+[1-9]\d{1,14}$/;
export const OTP = /^\d{6}$/;
export const OPAQUE_TOKEN = /^[a-f0-9]{64}$/;
export const sha256 = value => crypto.createHash('sha256').update(value).digest('hex');
export const opaqueToken = () => crypto.randomBytes(32).toString('hex');
export const hashOtp = (phone, otp, secret) => crypto.createHmac('sha256', secret).update(phone + otp).digest('hex');
export const equalHash = (stored, candidate) => {
  // Always compare fixed-size buffers, including missing/malformed stored values.
  const valid = typeof stored === 'string' && /^[a-f0-9]{64}$/.test(stored);
  return crypto.timingSafeEqual(Buffer.from(valid ? stored : '0'.repeat(64), 'hex'), Buffer.from(candidate, 'hex')) && valid;
};
export const signAccess = (user, mfa = false) => jwt.sign({ role: user.role, mfa }, process.env.JWT_ACCESS_SECRET, {
  subject: String(user._id), algorithm: 'HS256', expiresIn: '15m', issuer: 'oeja-auth', audience: 'oeja-api',
});

export function verifyAccess(token) {
  const decoded = jwt.verify(token, process.env.JWT_ACCESS_SECRET, {
    algorithms: ['HS256'], issuer: 'oeja-auth', audience: 'oeja-api',
  });
  if (typeof decoded.sub !== 'string' || !/^[a-f0-9]{24}$/i.test(decoded.sub) ||
      !['Patient', 'Helper', 'Researcher', ...STAFF_ROLES].includes(decoded.role) ||
      (decoded.role !== 'Patient' && decoded.mfa !== true)) {
    throw new jwt.JsonWebTokenError('Invalid access claims');
  }
  return decoded;
}
