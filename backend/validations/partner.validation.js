import Joi from 'joi';

export const PARTNER_TYPES = ['Hospital', 'Clinic', 'Pharmacy', 'Lab', 'Ambulance', 'Chemist'];

/** "+91 98110-00047", "098110 00047" and "9811000047" all become the ten digits stored on the account. */
export function normalizeIndianMobile(value) {
  if (typeof value !== 'string') return value;
  let digits = value.replace(/[\s\-().]/g, '');
  if (/^\+91\d{10}$/.test(digits)) digits = digits.slice(3);
  else if (/^91\d{10}$/.test(digits)) digits = digits.slice(2);
  else if (/^0\d{10}$/.test(digits)) digits = digits.slice(1);
  return digits;
}

const optionalText = (max) => Joi.string().trim().max(max).allow('').default('');

const indianMobile = Joi.string()
  .custom((value, helpers) => {
    const digits = normalizeIndianMobile(value);
    return /^[6-9]\d{9}$/.test(digits) ? digits : helpers.error('string.pattern.base');
  });

/**
 * POST /api/auth/register-partner (multipart; the files are checked separately).
 * Shared by the web PartnerRegister form and the mobile app, so fields only the web sends are optional.
 */
export const partnerRegistrationSchema = Joi.object({
  contactFullName: Joi.string().trim().min(2).max(100).pattern(/^[\p{L}][\p{L} .'-]*$/u).required()
    .messages({ 'string.pattern.base': 'Contact name can contain letters, spaces, dots, apostrophes and hyphens only' }),
  contactRole: Joi.string().valid('Owner', 'Manager', '').default(''),
  contactEmail: Joi.string().trim().lowercase().max(254).email().required(),
  contactPhone: indianMobile.required()
    .messages({ 'string.pattern.base': 'Contact phone must be a 10-digit Indian mobile number starting with 6-9' }),
  password: Joi.string().min(8).max(72).required()
    .custom((value, helpers) => (Buffer.byteLength(value, 'utf8') <= 72 ? value : helpers.error('string.max', { limit: 72 })))
    .messages({ 'string.max': 'Password must be at most 72 characters' }),

  orgName: Joi.string().trim().min(2).max(150).pattern(/[A-Za-z0-9]/).required()
    .messages({ 'string.pattern.base': 'Organization name must contain a letter or digit' }),
  partnerType: Joi.string().valid(...PARTNER_TYPES).required(),
  registrationNumber: Joi.string().trim().pattern(/^[A-Za-z0-9][A-Za-z0-9 \-/.#]{2,59}$/).required()
    .messages({ 'string.pattern.base': 'Registration number must be 3-60 letters, digits, spaces or - / . #' }),
  address: Joi.string().trim().min(3).max(300).required(),
  officialPhone: Joi.string().trim().allow('').default('')
    .custom((value, helpers) => {
      if (!value) return value;
      const digits = value.replace(/[\s\-().]/g, '');
      return /^\+?\d{8,15}$/.test(digits) ? normalizeIndianMobile(digits) : helpers.error('string.pattern.base');
    })
    .messages({ 'string.pattern.base': 'Official phone must be 8-15 digits' }),
  officialEmail: Joi.string().trim().lowercase().max(254).email().allow('').default(''),

  city: optionalText(60),
  state: optionalText(60),
  pincode: Joi.string().trim().pattern(/^[1-9]\d{5}$/).allow('').default('')
    .messages({ 'string.pattern.base': 'Pincode must be 6 digits' }),
  landmark: optionalText(100),
  description: optionalText(1000),
  drugLicenseNumber: optionalText(60),
  establishmentYear: Joi.alternatives()
    .try(Joi.number().integer().min(1800).max(new Date().getFullYear()), Joi.string().valid(''))
    .default(''),
});

/** Returns { value } or { errors: [{ field, message }] }; unknown fields are dropped. */
export function validatePartnerRegistration(body) {
  const { error, value } = partnerRegistrationSchema.validate(body ?? {}, { abortEarly: false, stripUnknown: true, convert: true });
  if (error) return { errors: error.details.map((d) => ({ field: d.path.join('.'), message: d.message.replace(/"/g, '') })) };
  return { value };
}
