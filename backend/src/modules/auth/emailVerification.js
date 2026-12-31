import Joi from 'joi';
import transporter from '../../../config/emailConfig.js';
import { OPAQUE_TOKEN, sha256 } from './crypto.js';
import { AuthError } from './otp.store.js';

const emailSchema = Joi.string().trim().lowercase().max(254).email({ tlds: { allow: false } }).required();
export const registrationKinds = new Set(['patient', 'doctor', 'partner', 'helper']);
export const normalizeEmail = input => {
  const { error, value } = emailSchema.validate(input);
  return error ? null : value;
};

export const registrationProofKey = token => `email:registration:proof:${sha256(token)}`;

export async function sendEmailCode(email, otp, scope) {
  const purpose = scope === 'email-password-reset'
    ? { subject: 'Your OejaSwasthSetu password reset code', label: 'password reset code' }
    : { subject: ['email-login', 'email-google-sign-in'].includes(scope) ? 'Your OejaSwasthSetu sign-in code' : scope === 'email-askdoc-guest' ? 'Your Oeja SwasthSetu AskDoc verification code' : 'Verify your OejaSwasthSetu email', label: 'verification code' };
  try {
    const result = await transporter.sendMail({
      from: { name: 'OejaSwasthSetu', address: process.env.EMAIL_USER },
      to: { address: email, name: '' },
      subject: purpose.subject,
      text: `Your ${purpose.label} is ${otp}. It expires in 5 minutes. If you did not request it, you can ignore this email.`,
    });
    if (!result.accepted?.length) throw new Error('Recipient was not accepted');
  } catch {
    throw new AuthError(503, 'EMAIL_DELIVERY_FAILED', 'We could not send a verification code. Check the email address or try again in a few minutes.');
  }
}

const verificationRequired = res => res.status(403).json({
  code: 'EMAIL_VERIFICATION_REQUIRED',
  message: 'Verify your email with a new code to continue registration.',
});

export const loadRegistrationProof = kind => async (req, res, next) => {
  const token = req.get('X-Registration-Verification');
  if (!token || !OPAQUE_TOKEN.test(token)) return verificationRequired(res);
  try {
    const redis = req.app.locals.authRedis;
    if (redis?.status !== 'ready') throw new Error('Authentication storage unavailable');
    const proof = JSON.parse(await redis.get(registrationProofKey(token)));
    if (!proof || proof.kind !== kind) return verificationRequired(res);
    req.registrationEmail = proof.email;
    req.registrationGoogleSubject = proof.googleSubject;
    next();
  } catch {
    return res.status(503).json({ code: 'AUTH_UNAVAILABLE', message: 'Email verification is temporarily unavailable.' });
  }
};

export const requireRegistrationEmail = field => (req, res, next) => {
  if (normalizeEmail(req.body?.[field]) !== req.registrationEmail) return verificationRequired(res);
  next();
};
