import Joi from 'joi';

// ── Registration ─────────────────────────────────────────────────────────────

export const registerSchema = Joi.object({
  firstName: Joi.string()
    .trim()
    .required()
    .messages({
      'string.empty': 'First name is required',
      'any.required': 'First name is required',
    }),

  lastName: Joi.string()
    .trim()
    .required()
    .messages({
      'string.empty': 'Last name is required',
      'any.required': 'Last name is required',
    }),

  email: Joi.string()
    .trim()
    .email()
    .required()
    .lowercase()
    .messages({
      'string.email': 'Please provide a valid email',
      'string.empty': 'Email is required',
      'any.required': 'Email is required',
    }),

  password: Joi.string()
    .min(8)
    .required()
    .messages({
      'string.min': 'Password must be at least 8 characters long',
      'string.empty': 'Password is required',
      'any.required': 'Password is required',
    }),

  phone: Joi.string()
    .required()
    .regex(/^[0-9]{10}$/)
    .messages({
      'string.pattern.base': 'Phone number must be 10 digits',
      'string.empty': 'Phone number is required',
      'any.required': 'Phone number is required',
    }),

  role: Joi.string()
    .valid('Patient', 'Volunteer')
    .required()
    .messages({
      'any.only': 'Role must be Patient or Volunteer',
      'any.required': 'Role is required',
    }),

  // Optional fields depending on role
  dateOfBirth: Joi.date().iso().optional(),
  gender: Joi.string()
    .valid('Male', 'Female', 'Other', 'Prefer not to say', '')
    .optional(),
  address: Joi.when('role', {
    is: 'Patient',
    then: Joi.object({
      building: Joi.string().trim().max(100).allow(''),
      street: Joi.string().trim().max(100).allow(''),
      locality: Joi.string().trim().max(100).required(),
      landmark: Joi.string().trim().max(100).allow(''),
      city: Joi.string().trim().max(100).required(),
      district: Joi.string().trim().max(100).required(),
      state: Joi.string().trim().max(100).required(),
      zipCode: Joi.string().trim().pattern(/^[1-9][0-9]{5}$/).required(),
      country: Joi.string().trim().valid('India').default('India'),
    }),
    otherwise: Joi.strip(),
  }),
  skillTags: Joi.array().items(Joi.string().trim()).optional(),
});

// ── Login ────────────────────────────────────────────────────────────────────

export const loginSchema = Joi.object({
  email: Joi.string()
    .trim()
    .email()
    .required()
    .lowercase()
    .messages({
      'string.email': 'Please provide a valid email',
      'string.empty': 'Email is required',
      'any.required': 'Email is required',
    }),

  password: Joi.string()
    .required()
    .messages({
      'string.empty': 'Password is required',
      'any.required': 'Password is required',
    }),
});
