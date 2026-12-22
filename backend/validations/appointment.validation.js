import Joi from 'joi';

import { appointmentDurations, isConsultationAmount } from '../utils/appointmentPricing.js';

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
    .custom((value, helpers) => {
      const input = String(value).trim();
      const format24 = /^([01]\d|2[0-3]):[0-5]\d$/;
      const format12 = /^([1-9]|1[0-2]):([0-5]\d)\s?(AM|PM)$/i;

      if (format24.test(input)) {
        return input;
      }

      const match = input.match(format12);
      if (match) {
        let hour = Number(match[1]);
        const minute = match[2];
        const meridiem = match[3].toUpperCase();

        if (meridiem === 'PM' && hour < 12) hour += 12;
        if (meridiem === 'AM' && hour === 12) hour = 0;

        return `${String(hour).padStart(2, '0')}:${minute}`;
      }

      return helpers.message('Time slot must be in HH:MM format');
    }, 'Time slot normalization')
    .required()
    .messages({
      'any.required': 'Time slot is required',
    }),

  mode: Joi.string().valid('Online', 'Offline').default('Offline'),
  durationMinutes: Joi.when('mode', {
    is: 'Online', then: Joi.number().valid(5), otherwise: Joi.number().valid(...appointmentDurations),
  }),
  expectedFee: Joi.number()
    .custom((value, helpers) => isConsultationAmount(value) ? value : helpers.error('number.precision', { limit: 2 }))
    .when('durationMinutes', { is: Joi.exist(), then: Joi.required() }),
  demoPayment: Joi.object({
    reference: Joi.string().pattern(/^demo-[a-zA-Z0-9-]{8,80}$/).required(),
    method: Joi.string().valid('upi', 'card', 'netbanking', 'free').when('...mode', {
      is: 'Offline', then: Joi.string().valid('cash'),
    }).required(),
  }),
  testName: Joi.string().trim().max(200).optional(),
  symptoms: Joi.string().trim().max(1000).optional(),
})
  // At least one of doctorId or doctor must be present
  .or('doctorId', 'doctor')
  .with('demoPayment', ['expectedFee', 'durationMinutes'])
  .oxor('demoPayment', 'testName')
  .messages({
    'object.missing': 'doctorId is required',
  });

// ── Update Appointment Status ────────────────────────────────────────────────

export const updateStatusSchema = Joi.object({
  status: Joi.string()
    .valid('Accepted', 'Live', 'Completed', 'Cancelled', 'Rejected')
    .required()
    .messages({
      'any.only': 'Status must be one of: Accepted, Live, Completed, Cancelled, Rejected',
      'any.required': 'Status is required',
    }),
});
