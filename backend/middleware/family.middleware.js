import FamilyLink from '../models/FamilyLink.js';
import Patient from '../models/Patient.js';
import AuditLog from '../models/AuditLog.js';
import logger from '../utils/logger.js';
import { familyError } from '../services/family.service.js';

/**
 * Family context middleware — Phase 5.
 *
 * `actingFor` reads the optional `X-Acting-For` header and converts it into an
 * authorized request context. It is deliberately strict: a present-but-invalid
 * header is a 400, never a silent fallback to "self" (decision D5).
 */

// ObjectIds are matched as 24 hex characters before any database access. This
// rejects array values, sentinels such as "self", empty strings and short ids
// without exposing them to Mongoose casting.
const OBJECT_ID = /^[a-f0-9]{24}$/i;

/**
 * Write a denial audit row outside any transaction.
 *
 * A refused request rolls back its own transaction, so the security event must
 * be persisted independently or it would disappear with the failed operation.
 * The write is fire-and-forget: an audit failure must never mask the 403.
 */
const auditDenial = (req, code, targetPatient) => {
  AuditLog.create({
    action: 'FAMILY_ACCESS_DENIED',
    performedBy: req.user?._id || null,
    targetPatient: targetPatient || null,
    details: JSON.stringify({ code, path: req.originalUrl, method: req.method }),
  }).catch((error) => {
    // Log only the failure type — never the request body (it may contain PII).
    logger.warn('Family denial audit write failed', { code, errorName: error.name });
  });
};

const deny = (req, res, status, code, message, targetPatient = null) => {
  auditDenial(req, code, targetPatient);
  return familyError(res, status, code, message);
};

/**
 * Resolve the profile the caller wants to act for.
 *
 * Access is strictly owner -> dependent: the caller must own an active
 * FamilyLink pointing at the target profile. A linked adult therefore cannot
 * pivot into the owner's (or anyone else's) context.
 */
export const actingFor = async (req, res, next) => {
  try {
    // Guests and staff have no family context. Refusing here means the header
    // can never widen the privileges of a non-patient account.
    if (!req.user || req.user.role !== 'Patient' || !req.patient) {
      return familyError(
        res,
        403,
        'FAMILY_CONTEXT_REQUIRED',
        'A patient session is required to select a family profile'
      );
    }

    const header = req.headers['x-acting-for'];

    // Express folds repeated headers into a comma-joined string; an array is
    // also possible through programmatic clients. Either way two contexts were
    // requested at once, which is always invalid.
    if (Array.isArray(header) || (typeof header === 'string' && header.includes(','))) {
      return deny(req, res, 400, 'INVALID_ACTING_FOR', 'Exactly one X-Acting-For value is allowed');
    }

    // No header means "act as yourself" — the safe default for every route.
    if (header === undefined) {
      req.actorPatient = req.patient;
      req.actingLink = null;
      req.actingForSelf = true;
      return next();
    }

    // An empty string, "self", a 12-character prefix or any non-hex value is a
    // client bug or an attack attempt: reject it instead of guessing intent.
    const value = typeof header === 'string' ? header.trim() : '';
    if (!OBJECT_ID.test(value)) {
      return deny(req, res, 400, 'INVALID_ACTING_FOR', 'X-Acting-For must be a 24-character profile id');
    }

    // Selecting your own id is normalized to self rather than requiring a link.
    if (req.patient._id.equals(value)) {
      req.actorPatient = req.patient;
      req.actingLink = null;
      req.actingForSelf = true;
      return next();
    }

    // `.select()` limits the payload to the fields the family API exposes, so a
    // looked-up profile never carries medical history or identifiers into the
    // request object.
    const target = await Patient.findById(value).select(
      '_id user managedBy name oejaId dateOfBirth bloodGroup isMinor'
    );
    // Collapse 404/403 existence oracle: do not return 404 if profile is missing,
    // return 403 NO_FAMILY_PERMISSION so authenticated callers cannot enumerate valid Patient IDs.
    if (!target) {
      return deny(
        req,
        res,
        403,
        'NO_FAMILY_PERMISSION',
        'You do not have permission to act for this profile',
        value
      );
    }

    // The link must be owned by the caller AND active. Checking `ownerUser`
    // rather than merely "a link exists" is what prevents lateral movement.
    const link = await FamilyLink.findOne({
      ownerUser: req.user._id,
      patient: target._id,
      status: 'active',
    }).select('relationship permissions patient');

    if (!link) {
      return deny(
        req,
        res,
        403,
        'NO_FAMILY_PERMISSION',
        'You do not have permission to act for this profile',
        target._id
      );
    }

    // Keep the caller's own profile for audit/compare, then swap the request
    // context. `req.patient` is the single acting-profile field (decision 5.2);
    // no `req.profile` alias is introduced.
    req.actorPatient = req.patient;
    req.actingLink = link;
    req.actingForSelf = false;
    req.patient = target;

    return next();
  } catch (error) {
    return next(error);
  }
};

/**
 * Require a specific permission on the resolved link.
 * Acting as yourself never needs a grant: your own account keeps its own rights.
 */
export const requirePermission = (permission) => (req, res, next) => {
  if (req.actingForSelf) return next();

  const granted = req.actingLink?.permissions?.[permission] === true;
  if (!granted) {
    return deny(
      req,
      res,
      403,
      'NO_FAMILY_PERMISSION',
      `Family permission "${permission}" is required`,
      req.patient?._id
    );
  }

  return next();
};

/**
 * Variant of `actingFor` for routes shared by patients and staff.
 *
 * A doctor or admin must never be swapped into a patient profile by a request
 * header, so those roles fall through to their own `authorizeRoles` gate. Only
 * a patient session gets the family context treatment.
 */
export const actingForIfPatient = (req, res, next) =>
  req.user?.role === 'Patient' ? actingFor(req, res, next) : next();

/**
 * Variant of `requirePermission` for the same shared routes. Non-patient roles
 * are authorized by their own role gate instead of a family grant.
 */
export const requirePermissionIfPatient = (permission) => (req, res, next) =>
  req.user?.role === 'Patient' ? requirePermission(permission)(req, res, next) : next();
