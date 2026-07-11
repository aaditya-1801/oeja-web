import Joi from 'joi';

// MongoDB ObjectId is a 24-character hex string.
const objectId = Joi.string()
  .regex(/^[0-9a-fA-F]{24}$/)
  .messages({ 'string.pattern.base': '{{#label}} must be a valid ID' });

// ── Book Appointment ─────────────────────────────────────────────────────────

export const bookAppointmentSchema = Joi.object({
  // Accept both 'doctorId' and 'doctor' to match frontend flexibility
  doctorId: objectId.optional(),
  doctor: objectId.optional(),

  date: Joi.date()
    .iso()
    .required()
    .messages({
      'date.format': 'Date must be a valid ISO date',
      'any.required': 'Appointment date is required',
    }),

  timeSlot: Joi.string()
    .regex(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/)
    .required()
    .messages({
      'string.pattern.base': 'Time slot must be in HH:MM format',
      'any.required': 'Time slot is required',
    }),

  testName: Joi.string().trim().max(200).optional(),
  symptoms: Joi.string().trim().max(1000).optional(),
})
  // At least one of doctorId or doctor must be present
  .or('doctorId', 'doctor')
  .messages({
    'object.missing': 'doctorId is required',
  });

// ── Update Appointment Status ────────────────────────────────────────────────

export const updateStatusSchema = Joi.object({
  status: Joi.string()
    .valid('Accepted', 'Completed', 'Cancelled', 'Rejected')
    .required()
    .messages({
      'any.only': 'Status must be one of: Accepted, Completed, Cancelled, Rejected',
      'any.required': 'Status is required',
    }),
});
