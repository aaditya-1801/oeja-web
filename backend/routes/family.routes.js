import express from 'express';
import { authenticate, loadProfile } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import { validateRequest } from '../middleware/validate.middleware.js';
import { actingFor, requirePermission } from '../middleware/family.middleware.js';
import { FamilyError, familyError } from '../services/family.service.js';
import { AuthError } from '../src/modules/auth/otp.store.js';
import {
  getFamilyContext,
  getActingProfile,
  getFamilyMembers,
  createFamilyMember,
  updateFamilyMember,
  inviteFamilyMember,
  cancelFamilyInvite,
  requestClaim,
  verifyProfileClaim,
  updateFamilyPermissions,
  revokeFamilyLink,
  declineFamilyInvite,
} from '../controllers/family.controller.js';
import {
  createFamilyMemberSchema,
  updateFamilyMemberSchema,
  inviteFamilyMemberSchema,
  claimOtpRequestSchema,
  claimOtpVerifySchema,
  updateFamilyPermissionsSchema,
} from '../validations/family.validation.js';

const router = express.Router();

/**
 * Family routes — mounted at /api/family by the master router.
 *
 * Authenticated routes use the modern chain (`authenticate` -> `loadProfile`),
 * which hydrates `req.user` + `req.patient` from the current token. Claims are
 * deliberately public: the invitee proves identity with an OTP before an account
 * session exists.
 */
const patientOnly = [authenticate, loadProfile, authorizeRoles('Patient')];

/**
 * @route   GET /api/family/context
 * @desc    Resolve the current acting profile from X-Acting-For
 * @access  Private (Patient)
 */
router.get('/context', ...patientOnly, actingFor, getFamilyContext);

/**
 * @route   GET /api/family/profile
 * @desc    Basic details of the acting profile (requires viewRecords)
 * @access  Private (Patient)
 */
router.get('/profile', ...patientOnly, actingFor, requirePermission('viewRecords'), getActingProfile);

/**
 * @route   GET /api/family/members
 * @desc    Managed profiles, pending invitations and shared-with consents
 * @access  Private (Patient)
 */
router.get('/members', ...patientOnly, getFamilyMembers);

/**
 * @route   POST /api/family/members
 * @desc    Create a managed profile (child/dependent)
 * @access  Private (Patient)
 */
router.post(
  '/members',
  ...patientOnly,
  validateRequest(createFamilyMemberSchema),
  createFamilyMember
);

/**
 * @route   PUT /api/family/members/:patientId
 * @desc    Update a managed profile; linked adults are refused (D5)
 * @access  Private (Patient, link owner)
 */
router.put(
  '/members/:patientId',
  ...patientOnly,
  validateRequest(updateFamilyMemberSchema),
  updateFamilyMember
);

/**
 * @route   POST /api/family/invites
 * @desc    Invite an adult patient to the family circle (re-invite resets, D3)
 * @access  Private (Patient)
 */
router.post(
  '/invites',
  ...patientOnly,
  validateRequest(inviteFamilyMemberSchema),
  inviteFamilyMember
);

/**
 * @route   DELETE /api/family/invites/:linkId
 * @desc    Cancel a pending invitation
 * @access  Private (Patient, invite owner)
 */
router.delete('/invites/:linkId', ...patientOnly, cancelFamilyInvite);

/**
 * @route   POST /api/family/invites/:linkId/decline
 * @desc    Decline a pending invitation
 * @access  Private (Patient, invitee)
 */
router.post('/invites/:linkId/decline', ...patientOnly, declineFamilyInvite);

/**
 * @route   POST /api/family/claims/otp
 * @desc    Request an OTP for a pending invitation (enumeration-safe, D2)
 * @access  Public
 */
router.post('/claims/otp', validateRequest(claimOtpRequestSchema), requestClaim);

/**
 * @route   POST /api/family/claims/verify
 * @desc    Claim a profile after proving phone ownership (D1: consume post-commit)
 * @access  Public
 */
router.post('/claims/verify', validateRequest(claimOtpVerifySchema), verifyProfileClaim);

/**
 * @route   PATCH /api/family/links/:linkId
 * @route   PUT /api/family/links/:linkId
 * @desc    Change the permissions granted to a linked member (linked adult only, D5(ii))
 * @access  Private (Patient, linked adult)
 */
router.patch(
  '/links/:linkId',
  ...patientOnly,
  validateRequest(updateFamilyPermissionsSchema),
  updateFamilyPermissions
);
router.put(
  '/links/:linkId',
  ...patientOnly,
  validateRequest(updateFamilyPermissionsSchema),
  updateFamilyPermissions
);

/**
 * @route   DELETE /api/family/links/:linkId
 * @desc    Revoke an accepted link (409 while an invitation is unclaimed, D4)
 * @access  Private (Patient, link owner)
 */
router.delete('/links/:linkId', ...patientOnly, revokeFamilyLink);

/**
 * Route-scoped error mapping.
 * Keeps the family envelope `{ success, code, message }` (decision 5.3) while
 * leaving the global error handler untouched for genuine server failures.
 */
router.use((error, req, res, next) => {
  if (error instanceof FamilyError) {
    return familyError(res, error.status, error.code, error.message);
  }

  // The shared OTP store throws AuthError for invalid/expired/locked codes and
  // for rate limits; expose it with the same shape as the auth module.
  if (error instanceof AuthError) {
    if (error.retryAfter > 0) {
      res.set('Retry-After', String(Math.ceil(error.retryAfter / 1000)));
    }
    return familyError(res, error.status, error.code, error.message);
  }

  return next(error);
});

export default router;
