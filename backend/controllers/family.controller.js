import { apiSuccess } from '../utils/apiResponse.js';
import {
  describeActingContext,
  listFamily,
  createManagedProfile,
  updateManagedProfile,
  inviteAdult,
  cancelInvite,
  requestClaimOtp,
  verifyClaim,
  updatePermissions,
  revokeLink,
  declineInvite,
  toPublicProfile,
} from '../services/family.service.js';

/**
 * Family controllers — thin HTTP layer.
 *
 * Business rules, transactions and audit rows live in `family.service.js`.
 * Every handler forwards unexpected errors to the router-level error middleware,
 * which maps `FamilyError`/`AuthError` into the standard envelope. Express 4 does
 * not auto-forward rejected promises, hence the explicit try/catch.
 */

/**
 * The service needs the *caller's own* profile, not a swapped acting profile.
 * `actingFor` stores the original in `actorPatient`; routes without that
 * middleware fall back to `req.patient`.
 */
const actorOf = (req) => ({
  user: req.user,
  patient: req.actorPatient || req.patient,
  ip: req.ip,
});

// The OTP store is created once by the auth module and shared through app.locals
// so family claims reuse the same Redis connection, secret and rate limits.
const otpStoreOf = (req) => req.app?.locals?.otpStore || null;

// GET /api/family/context — which profile is selected, and with what rights.
export const getFamilyContext = (req, res) =>
  apiSuccess(res, 200, 'Family context resolved', describeActingContext(req));

// GET /api/family/profile — the currently acting profile's basic details.
export const getActingProfile = (req, res) =>
  apiSuccess(res, 200, 'Acting profile resolved', {
    ...toPublicProfile(req.patient),
    relationship: req.actingLink?.relationship || 'self',
    permissions: req.actingLink?.permissions || {
      viewRecords: true,
      bookAppointments: true,
      manageProfile: true,
    },
  });

// GET /api/family/members — managed profiles, pending invites and consents.
export const getFamilyMembers = async (req, res, next) => {
  try {
    return apiSuccess(res, 200, 'Family circle loaded', await listFamily(actorOf(req)));
  } catch (error) {
    return next(error);
  }
};

// POST /api/family/members — create a managed (unclaimed) profile.
export const createFamilyMember = async (req, res, next) => {
  try {
    const result = await createManagedProfile(actorOf(req), req.body);
    return apiSuccess(res, 201, 'Family profile created', result);
  } catch (error) {
    return next(error);
  }
};

// PUT /api/family/members/:patientId — owner edits a *managed* profile only (D5).
export const updateFamilyMember = async (req, res, next) => {
  try {
    const result = await updateManagedProfile(actorOf(req), req.params.patientId, req.body);
    return apiSuccess(res, 200, 'Family profile updated', result);
  } catch (error) {
    return next(error);
  }
};

// POST /api/family/invites — invite an adult patient by phone.
export const inviteFamilyMember = async (req, res, next) => {
  try {
    const result = await inviteAdult(actorOf(req), req.body, otpStoreOf(req));
    return apiSuccess(res, 202, 'Invitation saved', result);
  } catch (error) {
    return next(error);
  }
};

// DELETE /api/family/invites/:linkId — cancel a pending invitation.
export const cancelFamilyInvite = async (req, res, next) => {
  try {
    const result = await cancelInvite(actorOf(req), req.params.linkId);
    return apiSuccess(res, 200, 'Invitation cancelled', result);
  } catch (error) {
    return next(error);
  }
};

// POST /api/family/claims/otp — public, enumeration-safe OTP request.
export const requestClaim = async (req, res, next) => {
  try {
    const result = await requestClaimOtp({
      phone: req.body.phone,
      ip: req.ip,
      otpStore: otpStoreOf(req),
    });
    return apiSuccess(res, 202, result.message);
  } catch (error) {
    return next(error);
  }
};

// POST /api/family/claims/verify — public, OTP-verified claim (D1/D2).
export const verifyProfileClaim = async (req, res, next) => {
  try {
    const result = await verifyClaim({
      phone: req.body.phone,
      otp: req.body.otp,
      otpStore: otpStoreOf(req),
    });
    return apiSuccess(res, 200, 'Profile claimed', result);
  } catch (error) {
    return next(error);
  }
};

// PATCH /api/family/links/:linkId — owner changes a linked member's permissions.
export const updateFamilyPermissions = async (req, res, next) => {
  try {
    const result = await updatePermissions(actorOf(req), req.params.linkId, req.body);
    return apiSuccess(res, 200, 'Permissions updated', result);
  } catch (error) {
    return next(error);
  }
};

// DELETE /api/family/links/:linkId — revoke an accepted link (D4: 409 if invited).
export const revokeFamilyLink = async (req, res, next) => {
  try {
    const result = await revokeLink(actorOf(req), req.params.linkId);
    return apiSuccess(res, 200, 'Family link revoked', result);
  } catch (error) {
    return next(error);
  }
};

// POST /api/family/invites/:linkId/decline — decline a pending invitation.
export const declineFamilyInvite = async (req, res, next) => {
  try {
    const result = await declineInvite(actorOf(req), req.params.linkId);
    return apiSuccess(res, 200, 'Invitation declined', result);
  } catch (error) {
    return next(error);
  }
};
