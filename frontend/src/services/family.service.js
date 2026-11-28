import api from './api';

/**
 * Family API client (Phase 5 + 6).
 *
 * All calls go through the shared axios instance, which attaches the bearer
 * token and the `X-Acting-For` context header. Each helper unwraps the
 * `{ success, message, data }` envelope so components receive plain payloads.
 */

const payload = (response) => response.data?.data;

// ── Context & circle ────────────────────────────────────────────────────────
export const getFamilyContext = async () => payload(await api.get('/family/context'));

export const getActingProfile = async () => payload(await api.get('/family/profile'));

export const getFamilyMembers = async () => payload(await api.get('/family/members'));

// ── Managed profiles (Phase 5) ──────────────────────────────────────────────
export const createFamilyMember = async (member) =>
  payload(await api.post('/family/members', member));

export const updateFamilyMember = async (patientId, changes) =>
  payload(await api.put(`/family/members/${patientId}`, changes));

// ── Linked adults (Phase 6) ─────────────────────────────────────────────────
export const inviteFamilyAdult = async (invite) =>
  payload(await api.post('/family/invites', invite));

export const cancelFamilyInvite = async (linkId) =>
  payload(await api.delete(`/family/invites/${linkId}`));

export const requestClaimOtp = async (phone) =>
  payload(await api.post('/family/claims/otp', { phone }));

export const verifyProfileClaim = async (phone, otp) =>
  payload(await api.post('/family/claims/verify', { phone, otp }));

export const updateFamilyPermissions = async (linkId, permissions) =>
  payload(await api.patch(`/family/links/${linkId}`, permissions));

export const revokeFamilyLink = async (linkId) =>
  payload(await api.delete(`/family/links/${linkId}`));
