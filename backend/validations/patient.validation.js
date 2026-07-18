import Joi from 'joi';

// ── Update Patient Profile ───────────────────────────────────────────────────

export const updatePatientProfileSchema = Joi.object({
  dateOfBirth: Joi.date().iso().optional().messages({
    'date.format': 'Date of birth must be a valid ISO date',
  }),

  gender: Joi.string()
    .valid('Male', 'Female', 'Other', 'Prefer not to say', '')
    .optional()
    .messages({
      'any.only': 'Gender must be Male, Female, Other, or Prefer not to say',
    }),

  medicalHistory: Joi.string().trim().max(5000).allow('').optional(),

  allergies: Joi.array()
    .items(Joi.string().trim().max(200))
    .optional(),

  address: Joi.object({
    street: Joi.string().trim().max(300).allow('').optional(),
    city: Joi.string().trim().max(100).allow('').optional(),
    state: Joi.string().trim().max(100).allow('').optional(),
    zipCode: Joi.string().trim().max(10).allow('').optional(),
  }).optional(),

  bloodGroup: Joi.string()
    .valid('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', '')
    .optional(),

  emergencyContact: Joi.object({
    name: Joi.string().trim().max(100).allow('').optional(),
    phone: Joi.string().regex(/^[0-9]{10}$/).allow('').optional().messages({
      'string.pattern.base': 'Emergency contact phone must be 10 digits',
    }),
    relationship: Joi.string().trim().max(50).allow('').optional(),
  }).optional(),
});
