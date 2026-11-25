import Joi from 'joi';
import { FAMILY_RELATIONSHIPS } from '../models/FamilyLink.js';

/**
 * Family request schemas.
 *
 * Every schema ends with `.unknown(false)` because `validateRequest` runs with
 * `stripUnknown: true` globally: unknown keys would otherwise be silently
 * dropped. For family writes we prefer an explicit 400 so a client cannot
 * believe it changed `managedBy` (or any other protected field).
 */

// Matches the Patient model's blood-group enum, including the blank option used
// by the profile dropdown.
const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', ''];

// E.164, or the legacy 10-digit local form accepted by canonicalPhone().
const PHONE_PATTERN = /^(\+[1-9]\d{1,14}|\d{10})$/;

const permissionShape = {
  viewRecords: Joi.boolean(),
  bookAppointments: Joi.boolean(),
  manageProfile: Joi.boolean(),
};

const phoneField = Joi.string()
  .trim()
  .pattern(PHONE_PATTERN)
  .required()
  .messages({
    'string.empty': 'Phone number is required',
    'string.pattern.base': 'Phone number must be a valid mobile number',
    'any.required': 'Phone number is required',
  });

const relationshipField = Joi.string()
  .valid(...FAMILY_RELATIONSHIPS)
  .required()
  .messages({
    'any.only': `Relationship must be one of: ${FAMILY_RELATIONSHIPS.join(', ')}`,
    'any.required': 'Relationship is required',
  });

// A managed profile: created by a guardian for a child/dependent.
export const createFamilyMemberSchema = Joi.object({
  name: Joi.string()
    .trim()
    .min(1)
    .max(120)
    .required()
    .messages({
      'string.empty': 'Name is required',
      'string.max': 'Name must be 120 characters or fewer',
      'any.required': 'Name is required',
    }),
  relationship: relationshipField,
  // `max('now')` rejects future dates here; the service repeats the check so a
  // direct service call keeps the same guarantee.
  dateOfBirth: Joi.date().iso().max('now').optional().allow(null),
  isMinor: Joi.boolean().optional(),
  bloodGroup: Joi.string().valid(...BLOOD_GROUPS).optional(),
}).unknown(false);

// `relationship` is intentionally absent: reclassifying a link is a permissions
// operation, not a profile edit.
export const updateFamilyMemberSchema = Joi.object({
  name: Joi.string().trim().min(1).max(120).optional(),
  dateOfBirth: Joi.date().iso().max('now').optional().allow(null),
  isMinor: Joi.boolean().optional(),
  bloodGroup: Joi.string().valid(...BLOOD_GROUPS).optional(),
})
  .unknown(false)
  .min(1)
  .messages({ 'object.min': 'At least one field must be supplied' });

// Invite an existing adult patient into the circle.
// Deny-by-default: permissions default to all false if omitted.
export const inviteFamilyMemberSchema = Joi.object({
  phone: phoneField,
  relationship: relationshipField,
  permissions: Joi.object(permissionShape).unknown(false).optional().default(() => ({
    viewRecords: false,
    bookAppointments: false,
    manageProfile: false,
  })),
}).unknown(false);

// Public claim step 1 — request an OTP for the invited phone.
export const claimOtpRequestSchema = Joi.object({
  phone: phoneField,
}).unknown(false);

// Public claim step 2 — prove phone ownership. The OTP is exactly six digits,
// matching the auth module's contract.
export const claimOtpVerifySchema = Joi.object({
  phone: phoneField,
  otp: Joi.string()
    .pattern(/^\d{6}$/)
    .required()
    .messages({
      'string.pattern.base': 'OTP must be six digits',
      'string.empty': 'OTP is required',
      'any.required': 'OTP is required',
    }),
}).unknown(false);

// Partial permission update; the service merges with the stored values.
export const updateFamilyPermissionsSchema = Joi.object(permissionShape)
  .unknown(false)
  .min(1)
  .messages({ 'object.min': 'At least one permission must be supplied' });
