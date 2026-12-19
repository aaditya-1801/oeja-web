import Joi from 'joi';
import { isConsultationAmount } from '../utils/appointmentPricing.js';

const fee = Joi.number().positive().custom((value, helpers) =>
  isConsultationAmount(value) ? value : helpers.message({ custom: 'Enter a valid fee with up to two decimal places.' })
);

export const doctorRegistrationSchema = Joi.object({
  // User fields
  firstName: Joi.string()
    .required()
    .trim()
    .messages({
      'string.empty': 'First name is required',
    }),
  
  lastName: Joi.string()
    .required()
    .trim()
    .messages({
      'string.empty': 'Last name is required',
    }),
  
  email: Joi.string()
    .email()
    .required()
    .lowercase()
    .messages({
      'string.email': 'Please provide a valid email',
      'string.empty': 'Email is required',
    }),
  
  phone: Joi.string()
    .required()
    .regex(/^[0-9]{10}$/)
    .messages({
      'string.pattern.base': 'Phone number must be 10 digits',
      'string.empty': 'Phone number is required',
    }),
  
  password: Joi.string()
    .min(8)
    .required()
    .messages({
      'string.min': 'Password must be at least 8 characters long',
      'string.empty': 'Password is required',
    }),
  
  // Doctor Specific Fields
  specialization: Joi.string()
    .required()
    .trim()
    .messages({
      'string.empty': 'Specialization is required',
    }),
  
  medicalRegistrationNumber: Joi.string()
    .required()
    .trim()
    .messages({
      'string.empty': 'Medical Registration Number is required',
    }),
  
  qualifications: Joi.array()
    .items(
      Joi.object({
        degree: Joi.string()
          .valid('MBBS', 'MD', 'MS', 'DM', 'MCh', 'DNB', 'Other')
          .required()
          .messages({
            'any.only': 'Please select a valid degree',
            'string.empty': 'Degree is required',
          }),
        institution: Joi.string()
          .trim()
          .required()
          .messages({
            'string.empty': 'Institution name is required',
          }),
        yearCompleted: Joi.number()
          .integer()
          .min(1980)
          .max(new Date().getFullYear())
          .required()
          .messages({
            'number.min': 'Year must be after 1980',
            'number.max': `Year cannot be in the future`,
            'any.required': 'Year completed is required',
          }),
      })
    )
    .min(1)
    .required()
    .messages({
      'array.min': 'At least one qualification is required',
    }),
  
  experienceYears: Joi.number()
    .integer()
    .min(0)
    .max(70)
    .required()
    .messages({
      'number.base': 'Experience years must be a number',
      'number.min': 'Experience years cannot be negative',
      'number.max': 'Experience years cannot exceed 70',
    }),
  
  consultationMode: Joi.string().valid('Online', 'Offline', 'Both').default('Both'),
  clinicName: Joi.string()
    .when('consultationMode', { is: 'Online', then: Joi.strip(), otherwise: Joi.required() })
    .trim()
    .messages({
      'string.empty': 'Clinic/Hospital Name is required',
    }),
  
  clinicLatitude: Joi.number().min(-90).max(90),
  clinicLongitude: Joi.number().min(-180).max(180),
  clinicAddress: Joi.string()
    .when('consultationMode', { is: 'Online', then: Joi.strip(), otherwise: Joi.required() })
    .trim()
    .messages({
      'string.empty': 'Clinic/Hospital Address is required',
    }),
  
  clinicConsultationFee: fee.label('Clinic visit fee')
    .when('consultationMode', { is: 'Online', then: Joi.strip(), otherwise: Joi.required() }),
  onlineConsultationFee: fee.label('Online consultation fee')
    .when('consultationMode', { is: 'Offline', then: Joi.strip(), otherwise: Joi.required() }),

  availability: Joi.array()
    .unique('day')
    .custom((days, helpers) => {
      const minutes = time => Number(time.split(':')[0]) * 60 + Number(time.split(':')[1]);
      for (const day of days) {
        if (day.isAvailable && minutes(day.endTime) - minutes(day.startTime) < 30) {
          return helpers.message({ custom: 'Working hours must allow at least one 30-minute appointment.' });
        }
      }
      return days;
    })
    .items(
      Joi.object({
        day: Joi.string()
          .valid('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday')
          .required(),
        isAvailable: Joi.boolean().required(),
        startTime: Joi.string()
          .regex(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/)
          .required()
          .messages({
            'string.pattern.base': 'Start time must be in HH:MM format',
          }),
        endTime: Joi.string()
          .regex(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/)
          .required()
          .messages({
            'string.pattern.base': 'End time must be in HH:MM format',
          }),
      })
    )
    .messages({
      'array.base': 'Availability must be an array',
    }),
  
  // File upload URLs (these will be set from multer/cloudinary)
  // No validation needed here as they're handled by the upload middleware
}).and('clinicLatitude', 'clinicLongitude');

export const doctorRegistrationValidation = (data) => {
  // Older clients submit one shared rate. Never fill in a missing half of a split rate.
  if (data.consultationFee !== undefined && data.clinicConsultationFee === undefined && data.onlineConsultationFee === undefined) {
    data = { ...data, clinicConsultationFee: data.consultationFee, onlineConsultationFee: data.consultationFee };
  }
  return doctorRegistrationSchema.validate(data, {
    abortEarly: false,
    stripUnknown: true,
  });
};
