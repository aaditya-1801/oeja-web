import mongoose from 'mongoose';
import FamilyLink, { FAMILY_RELATIONSHIPS } from '../models/FamilyLink.js';
import Patient from '../models/Patient.js';
import User from '../models/User.js';
import AuditLog from '../models/AuditLog.js';
import logger from '../utils/logger.js';
import { canonicalPhone } from '../src/modules/auth/phone.js';
import { generateUniqueOejaId } from '../src/modules/auth/utils/oejaId.generator.js';

/**
 * Family service — Phase 5 (managed profiles) and Phase 6 (linked adults).
 *
 * All writes go through `runInTransaction` so a profile, its link and its audit
 * row either all exist or none of them do. Every state-changing action writes an
 * AuditLog row inside that same transaction (requirement D1/D2 support clause).
 */

// A guardian may manage a bounded number of unclaimed profiles. This is an
// abuse guard, not a clinical rule.
const MAX_MANAGED_PROFILES = 8;

// A managed profile is always fully controllable by its guardian; linked adults
// receive explicit grants instead.
const FULL_PERMISSIONS = Object.freeze({
    viewRecords: true,
    bookAppointments: true,
    manageProfile: true,
});

const PERMISSION_KEYS = Object.freeze(['viewRecords', 'bookAppointments', 'manageProfile']);

// ObjectIds are validated as hex strings before they ever reach a query, so a
// malformed value can never be coerced into a different document id.
const OBJECT_ID = /^[a-f0-9]{24}$/i;

/**
 * Typed service error carrying the HTTP status and machine-readable code that
 * the family router turns into the standard `{ success, code, message }` body.
 */
export class FamilyError extends Error {
    constructor(status, code, message = code) {
        super(message);
        this.name = 'FamilyError';
        this.status = status;
        this.code = code;
    }
}

/**
 * Emit the project's standard error envelope plus the family `code` field
 * (decision 5.3). Legacy controllers keep using `apiError` untouched.
 */
export const familyError = (res, statusCode, code, message, extra = {}) =>
    res.status(statusCode).json({ success: false, code, message, ...extra });

/**
 * Wrap a unit of work in the same transaction options used by the auth module:
 * snapshot reads + majority writes guarantee the link/profile pair is atomic.
 */
const runInTransaction = (callback) =>
    mongoose.connection.transaction(callback, {
        readConcern: { level: 'snapshot' },
        writeConcern: { w: 'majority' },
        readPreference: 'primary',
    });

/**
 * Persist one audit row.
 * `details` is a JSON string because the AuditLog schema stores text, and it is
 * built from codes only — never phone numbers, names, OTPs or token material.
 */
const writeAudit = (entry, session) =>
    AuditLog.create(
        [
            {
                action: entry.action,
                performedBy: entry.performedBy || null,
                targetPatient: entry.targetPatient || null,
                details: JSON.stringify(entry.details || {}),
            },
        ],
        session ? { session } : {}
    );

const permissionsOrDefault = (permissions) => {
    const picked = {};
    for (const key of PERMISSION_KEYS) {
        if (typeof permissions?.[key] === 'boolean') picked[key] = permissions[key];
    }
    // Deny-by-default: omitted or empty permissions default all operations to false.
    return Object.keys(picked).length ? {
        viewRecords: Boolean(picked.viewRecords),
        bookAppointments: Boolean(picked.bookAppointments),
        manageProfile: Boolean(picked.manageProfile),
    } : {
        viewRecords: false,
        bookAppointments: false,
        manageProfile: false,
    };
};

const pickDefined = (source, keys) => {
    const result = {};
    for (const key of keys) {
        if (source[key] !== undefined) result[key] = source[key];
    }
    return result;
};

const displayName = (user) =>
    `${user?.firstName || ''} ${user?.lastName || ''}`.trim() || 'Patient';

/**
 * Shape a Patient document for API responses.
 * A managed profile carries its own `name`; a linked legacy profile may only
 * have the populated User's name, so both sources are checked in order.
 */
const publicProfile = (patient, fallbackName = null) => {
    // Populated User detection: check user exists and is an object, but not a raw ObjectId.
    // This ensures phone-auth users without firstName do not lose lastName or default to 'Patient'.
    const isPopulatedUser = patient?.user && typeof patient.user === 'object' && !(patient.user instanceof mongoose.Types.ObjectId);
    const user = isPopulatedUser ? patient.user : null;
    return {
        _id: patient._id,
        name: patient.name || (user ? displayName(user) : null) || fallbackName,
        oejaId: patient.oejaId || null,
        dateOfBirth: patient.dateOfBirth || null,
        bloodGroup: patient.bloodGroup || '',
        // `isMinor` is re-derived from the date of birth on every read, so a
        // dependent automatically stops being a minor on their 18th birthday without
        // a background job. The stored flag remains only as a fallback for profiles
        // that have no DOB (and as an indexable hint).
        isMinor: deriveIsMinor(patient.dateOfBirth, patient.isMinor),
        // `linked` tells the UI whether the profile belongs to a real account yet.
        linked: Boolean(patient.user),
    };
};

// Re-exported for the controller so the acting-profile payload uses one shape.
export const toPublicProfile = publicProfile;

/**
 * A managed profile is a minor/dependent whose data the guardian keeps. The
 * flag is derived from the date of birth when one is supplied so the client
 * cannot mislabel an adult as a minor to unlock profile editing (D5).
 */
const deriveIsMinor = (dateOfBirth, fallback) => {
    if (!dateOfBirth) return fallback === true;

    const dob = new Date(dateOfBirth);

    if (Number.isNaN(dob.getTime()))
        return fallback === true;

    const eighteenthBirthday = new Date(dob);

    eighteenthBirthday.setFullYear(eighteenthBirthday.getFullYear() + 18);
    return eighteenthBirthday > new Date();
};

const assertDateOfBirth = (dateOfBirth) => {
    if (dateOfBirth === undefined || dateOfBirth === null) return;
    const dob = new Date(dateOfBirth);
    if (Number.isNaN(dob.getTime()) || dob > new Date()) {
        throw new FamilyError(400, 'VALIDATION_ERROR', 'Date of birth must be a valid past date');
    }
};

const normalizePhone = (value) => {
    try {
        return canonicalPhone(value);
    } catch {
        // canonicalPhone throws a plain Error; convert it to a client-safe 400.
        throw new FamilyError(400, 'VALIDATION_ERROR', 'Phone number must be a valid mobile number');
    }
};

/* ────────────────────────────────────────────────────────────────────────────
 * F2 — Acting context (used by the middleware's GET /family/context)
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * Describe the context `actingFor` resolved for the current request.
 * No database access: the middleware already loaded and authorized the link.
 */
export const describeActingContext = ({ actingForSelf, actingLink, patient }) => {
    if (!patient) {
        throw new FamilyError(404, 'FAMILY_MEMBER_NOT_FOUND', 'Patient profile not found');
    }
    return {
        actingForId: String(patient._id),
        isSelf: actingForSelf === true,
        relationship: actingLink ? actingLink.relationship : 'self',
        permissions: actingLink ? actingLink.permissions : { ...FULL_PERMISSIONS },
    };
};

/* ────────────────────────────────────────────────────────────────────────────
 * F3 — Managed profiles (Phase 5)
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * List everything in the caller's family circle.
 * Active members are populated; pending invitations are NOT populated because
 * the invitee's profile must stay private until they accept. The phone number is
 * returned only to the owner who typed it in.
 */
export async function listFamily(actor) {
    if (!actor?.patient) {
        throw new FamilyError(404, 'FAMILY_MEMBER_NOT_FOUND', 'Patient profile not found for this user');
    }

    const [activeLinks, invites, sharedWith] = await Promise.all([
        FamilyLink.find({ ownerUser: actor.user._id, status: 'active' })
            // Nested populate: the profile may not have its own `name` (legacy
            // patients keep theirs on the User), and it may belong to a linked adult.
            .populate({
                path: 'patient',
                select: 'name oejaId dateOfBirth bloodGroup isMinor user',
                populate: { path: 'user', select: 'firstName lastName' },
            })
            .sort({ createdAt: 1 })
            .lean(),
        FamilyLink.find({ ownerUser: actor.user._id, status: 'invited' })
            .select('+invitedPhone')
            .sort({ invitedAt: -1 })
            .lean(),
        // Transparency: which accounts may act for me, and with what rights.
        // Links the caller owns are excluded so the list only shows *other* people.
        FamilyLink.find({
            patient: actor.patient._id,
            ownerUser: { $ne: actor.user._id },
            status: 'active',
        })
            .populate('ownerUser', 'firstName lastName')
            .sort({ createdAt: 1 })
            .lean(),
    ]);

    return {
        self: { ...publicProfile(actor.patient, displayName(actor.user)), relationship: 'self' },
        members: activeLinks
            .filter((link) => link.patient)
            .map((link) => ({
                linkId: link._id,
                relationship: link.relationship,
                status: link.status,
                permissions: link.permissions,
                isManager: true,
                profile: publicProfile(link.patient),
            })),
        pendingInvites: invites.map((link) => ({
            linkId: link._id,
            relationship: link.relationship,
            status: link.status,
            invitedPhone: link.invitedPhone || null,
            invitedAt: link.invitedAt || null,
            permissions: link.permissions,
        })),
        sharedWith: sharedWith.map((link) => ({
            linkId: link._id,
            relationship: link.relationship,
            permissions: link.permissions,
            owner: link.ownerUser
                ? { firstName: link.ownerUser.firstName, lastName: link.ownerUser.lastName }
                : null,
        })),
    };
}

/**
 * Create a managed profile (child/dependent) owned by the caller.
 * The Patient document is created without a User so no login exists for it until
 * it is claimed in F5.
 */
export async function createManagedProfile(actor, payload) {
    // Joi already restricts this, but the service is a second boundary: a direct
    // caller must not be able to write a relationship the schema would reject at
    // save time (which would surface as a 500 instead of a 400).
    if (!FAMILY_RELATIONSHIPS.includes(payload.relationship)) {
        throw new FamilyError(400, 'VALIDATION_ERROR', 'A valid relationship is required');
    }

    const managedCount = await Patient.countDocuments({
        managedBy: actor.user._id,
        user: null,
    });

    if (managedCount >= MAX_MANAGED_PROFILES) {
        throw new FamilyError(
            409,
            'FAMILY_MEMBER_LIMIT',
            `A guardian can manage at most ${MAX_MANAGED_PROFILES} profiles`
        );
    }

    assertDateOfBirth(payload.dateOfBirth);

    const isMinor = deriveIsMinor(payload.dateOfBirth, payload.isMinor);

    const created = await runInTransaction(async (session) => {
        // Reuse the platform's collision-safe OEJA id generator inside the session.
        const oejaId = await generateUniqueOejaId(session);

        const [patient] = await Patient.create(
            [
                {
                    user: null, // No account is attached yet.
                    managedBy: actor.user._id, // Exactly one guardian owns this profile.
                    oejaId,
                    name: payload.name,
                    dateOfBirth: payload.dateOfBirth ?? null,
                    bloodGroup: payload.bloodGroup || '',
                    isMinor,
                },
            ],
            { session }
        );

        await FamilyLink.create(
            [
                {
                    ownerUser: actor.user._id,
                    patient: patient._id,
                    relationship: payload.relationship,
                    status: 'active',
                    permissions: { ...FULL_PERMISSIONS },
                    createdBy: actor.user._id,
                },
            ],
            { session }
        );

        await writeAudit(
            {
                action: 'FAMILY_MEMBER_CREATED',
                performedBy: actor.user._id,
                targetPatient: patient._id,
                details: { relationship: payload.relationship, isMinor },
            },
            session
        );

        return patient;
    });

    return {
        relationship: payload.relationship,
        profile: publicProfile(created),
    };
}

/**
 * Update a managed profile. Owner-only by construction (`ownerUser` filter) and
 * explicitly rejects linked adults: an owner may not rewrite another adult's
 * identity fields (D5 "owner-cannot-PUT").
 */
export async function updateManagedProfile(actor, patientId, payload) {
    // Validate the path id before querying, so a malformed value becomes a 400
    // instead of a Mongoose CastError (which would surface as a 500).
    if (!OBJECT_ID.test(String(patientId))) {
        throw new FamilyError(400, 'VALIDATION_ERROR', 'A valid family profile id is required');
    }

    const link = await FamilyLink.findOne({
        ownerUser: actor.user._id,
        patient: patientId,
        status: 'active',
    }).populate('patient', 'user managedBy name dateOfBirth');

    if (!link || !link.patient) {
        throw new FamilyError(404, 'FAMILY_MEMBER_NOT_FOUND', 'Family profile not found');
    }

    // D5: the guardian manages dependents, never another adult's profile.
    if (link.patient.user) {
        throw new FamilyError(
            403,
            'FAMILY_OWNER_CANNOT_EDIT_ADULT',
            'A linked adult must update their own profile'
        );
    }

    assertDateOfBirth(payload.dateOfBirth);

    const fields = pickDefined(payload, ['name', 'dateOfBirth', 'bloodGroup']);
    if (payload.isMinor !== undefined) {
        fields.isMinor = deriveIsMinor(payload.dateOfBirth ?? link.patient.dateOfBirth, payload.isMinor);
    }

    if (!Object.keys(fields).length) {
        throw new FamilyError(400, 'VALIDATION_ERROR', 'No updatable fields were supplied');
    }

    await runInTransaction(async (session) => {
        // `user: null` and `managedBy` in the filter make the write conditional on
        // the profile still being unclaimed: a concurrent claim turns this into a
        // no-op instead of overwriting a now-personal profile.
        const result = await Patient.updateOne(
            { _id: patientId, user: null, managedBy: actor.user._id },
            { $set: fields },
            { session }
        );

        if (!result.matchedCount) {
            throw new FamilyError(409, 'FAMILY_PROFILE_CLAIMED', 'This profile has already been claimed');
        }

        await writeAudit(
            {
                action: 'FAMILY_MEMBER_UPDATED',
                performedBy: actor.user._id,
                targetPatient: patientId,
                // Record which fields changed, never their values (values may be PII).
                details: { fields: Object.keys(fields) },
            },
            session
        );
    });

    const updated = await Patient.findById(patientId).select(
        'name oejaId dateOfBirth bloodGroup isMinor user'
    );

    return {
        relationship: link.relationship,
        profile: publicProfile(updated),
    };
}

/* ────────────────────────────────────────────────────────────────────────────
 * F4 — Linked adults: invitations (Phase 6)
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * Invite an adult (by phone) into the caller's family circle.
 *
 * Re-inviting is a reset, not an error (D3): an existing invited/revoked link
 * is reused so the `(ownerUser, patient)` unique index never blocks a second
 * attempt. Responses are identical whether or not the phone belongs to a known
 * account, so this endpoint cannot be used to enumerate registered patients.
 */
export async function inviteAdult(actor, payload, otpStore) {
    // Claiming requires an OTP; fail before writing anything if delivery is down.
    if (!otpStore) {
        throw new FamilyError(503, 'FAMILY_OTP_UNAVAILABLE', 'OTP delivery is temporarily unavailable');
    }

    // Direct service validation: validate relationship enum to throw 400 FamilyError
    // instead of 500 Mongoose ValidationError if invoked without HTTP validation middleware.
    if (!payload?.relationship || !FAMILY_RELATIONSHIPS.includes(payload.relationship)) {
        throw new FamilyError(
            400,
            'VALIDATION_ERROR',
            `Relationship must be one of: ${FAMILY_RELATIONSHIPS.join(', ')}`
        );
    }

    const phone = normalizePhone(payload.phone);

    const invitedUser = await User.findOne({
        authPhone: phone,
        role: 'Patient',
        isActive: true,
        status: 'Approved',
    }).select('_id firstName lastName');

    // Inviting yourself would create a self-referential link and a confusing UI.
    if (invitedUser && invitedUser._id.equals(actor.user._id)) {
        throw new FamilyError(400, 'FAMILY_SELF_INVITE', 'You cannot invite your own account');
    }

    // `patient` is null while the phone has no account; claiming fills it in later.
    const invitedPatient = invitedUser
        ? await Patient.findOne({ user: invitedUser._id }).select('_id user')
        : null;

    const existing = invitedPatient
        ? await FamilyLink.findOne({ ownerUser: actor.user._id, patient: invitedPatient._id })
        : await FamilyLink.findOne({
            ownerUser: actor.user._id,
            invitedPhone: phone,
            status: { $in: ['invited', 'pending', 'declined', 'revoked'] },
        });

    if (existing?.status === 'active') {
        throw new FamilyError(409, 'FAMILY_ALREADY_LINKED', 'This person is already in your family circle');
    }

    const previousStatus = existing ? existing.status : null;

    const linkId = await runInTransaction(async (session) => {
        const now = new Date();
        const write = {
            relationship: payload.relationship,
            permissions: permissionsOrDefault(payload.permissions),
            status: 'invited',
            invitedPhone: phone,
            invitedAt: now,
            respondedAt: null,
            acceptedAt: null,
            revokedAt: null,
            createdBy: actor.user._id,
            ...(invitedPatient ? { patient: invitedPatient._id } : {}),
        };

        let link;
        if (existing) {
            // D3 reset: re-arm the existing document with fresh invite metadata.
            // Scoped strictly to ownerUser and existing._id.
            link = await FamilyLink.findOneAndUpdate(
                { _id: existing._id, ownerUser: actor.user._id },
                { $set: write },
                {
                    new: true,
                    session,
                }
            );
        } else {
            [link] = await FamilyLink.create(
                [{ ownerUser: actor.user._id, ...write }],
                { session }
            );
        }

        await writeAudit(
            {
                action: existing ? 'FAMILY_INVITE_REOPENED' : 'FAMILY_INVITE_SENT',
                performedBy: actor.user._id,
                targetPatient: link.patient || null,
                // Store a relationship code, never the invited phone number.
                details: {
                    relationship: payload.relationship,
                    knownAccount: Boolean(invitedUser),
                    ...(previousStatus ? { previousStatus } : {}),
                },
            },
            session
        );

        return link._id;
    }).catch((error) => {
        // Two concurrent invites for the same (owner, profile) hit the unique index.
        // Map that race to the same 409 the sequential check returns.
        if (error?.code === 11000) {
            throw new FamilyError(409, 'FAMILY_ALREADY_LINKED', 'This person is already in your family circle');
        }
        throw error;
    });

    // Send only after the transaction commits: an SMS is an external side effect
    // and a transaction retry would otherwise deliver the code twice. An unknown
    // phone gets no message (there is no account that could claim it).
    if (invitedUser) {
        await otpStore.send(phone, actor.ip);
    }

    // The response is deliberately identical for known and unknown accounts: the
    // caller learns that an invitation was recorded, not whether the number is
    // registered on the platform (D2 enumeration guard).
    return { linkId, status: 'invited' };
}

/**
 * Cancel a still-pending invitation. Revoking is refused with 409 (D4) because
 * an unclaimed invite has no consent to withdraw yet — it must be cancelled.
 */
export async function cancelInvite(actor, linkId) {
    if (!OBJECT_ID.test(String(linkId))) {
        throw new FamilyError(400, 'VALIDATION_ERROR', 'A valid invitation id is required');
    }

    const link = await FamilyLink.findOne({
        _id: linkId,
        ownerUser: actor.user._id,
        status: 'invited',
    });

    if (!link) {
        throw new FamilyError(404, 'FAMILY_INVITE_NOT_FOUND', 'Pending invitation not found');
    }

    await runInTransaction(async (session) => {
        // Unset the invite identity so a cancelled invitation can never be claimed.
        await FamilyLink.updateOne(
            { _id: link._id, ownerUser: actor.user._id, status: 'invited' },
            {
                $set: { status: 'revoked', revokedAt: new Date() },
                $unset: { invitedPhone: 1 },
            },
            { session }
        );

        await writeAudit(
            {
                action: 'FAMILY_INVITE_CANCELLED',
                performedBy: actor.user._id,
                targetPatient: link.patient || null,
                details: { relationship: link.relationship },
            },
            session
        );
    });

    return { linkId: link._id, status: 'revoked' };
}

/* ────────────────────────────────────────────────────────────────────────────
 * F5 — Profile claiming (Phase 6)
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * Ask for an OTP on the invited phone number.
 *
 * D2 enumeration guard: the response is identical whether or not an invitation
 * exists, and no OTP is sent when there is nothing to claim. Rate limiting is
 * inherited from the shared OTP store (same counters as phone login).
 */
export async function requestClaimOtp({ phone: rawPhone, ip, otpStore }) {
    if (!otpStore) {
        throw new FamilyError(503, 'FAMILY_OTP_UNAVAILABLE', 'OTP delivery is temporarily unavailable');
    }

    const phone = normalizePhone(rawPhone);

    const pending = await FamilyLink.findOne({
        invitedPhone: phone,
        status: 'invited',
    })
        .select('_id')
        .lean();

    if (pending) {
        await otpStore.send(phone, ip);
    }

    // Always the same message and status, so this cannot be probed for invites.
    return { message: 'If this invitation is valid, an OTP has been sent' };
}

/**
 * Decline a pending invitation.
 * Sets status: 'declined', sets respondedAt to current time, and resets permissions to false.
 */
export async function declineInvite(actor, linkId) {
    if (!OBJECT_ID.test(String(linkId))) {
        throw new FamilyError(400, 'VALIDATION_ERROR', 'A valid invitation id is required');
    }

    const link = await FamilyLink.findOne({
        _id: linkId,
        status: { $in: ['invited', 'pending'] },
    }).populate('patient', 'user');

    if (!link) {
        throw new FamilyError(404, 'FAMILY_INVITE_NOT_FOUND', 'Pending invitation not found');
    }

    // Only the invited user can decline (either matching patient.user or matching authPhone)
    const isTargetUser = (link.patient?.user && String(link.patient.user) === String(actor.user._id)) ||
        (actor.user.authPhone && link.invitedPhone === actor.user.authPhone);

    if (!isTargetUser) {
        throw new FamilyError(403, 'NO_FAMILY_PERMISSION', 'You are not authorized to decline this invitation');
    }

    await runInTransaction(async (session) => {
        const updateResult = await FamilyLink.updateOne(
            { _id: link._id, status: { $in: ['invited', 'pending'] } },
            {
                $set: {
                    status: 'declined',
                    respondedAt: new Date(),
                    permissions: {
                        viewRecords: false,
                        bookAppointments: false,
                        manageProfile: false,
                    },
                },
                $unset: { invitedPhone: 1 },
            },
            { session }
        );

        if (updateResult.matchedCount !== 1) {
            throw new FamilyError(409, 'FAMILY_LINK_CONFLICT', 'Invitation was concurrently modified');
        }

        await writeAudit(
            {
                action: 'FAMILY_INVITE_DECLINED',
                performedBy: actor.user._id,
                targetPatient: link.patient?._id || null,
                details: { relationship: link.relationship },
            },
            session
        );
    });

    return { linkId: link._id, status: 'declined' };
}

/**
 * Claim a pending invitation (and, when applicable, the unclaimed managed
 * profile attached to it).
 *
 * D1: the OTP is verified WITHOUT consuming it, the database transaction runs,
 * and only then is the Redis key deleted. A commit failure therefore leaves the
 * code usable for a retry instead of burning it.
 */
export async function verifyClaim({ phone: rawPhone, otp, otpStore }) {
    if (!otpStore) {
        throw new FamilyError(503, 'FAMILY_OTP_UNAVAILABLE', 'OTP delivery is temporarily unavailable');
    }

    const phone = normalizePhone(rawPhone);

    // Read-only verification. Throws OTP_INVALID / OTP_LOCKED / rate-limit errors
    // and still counts failed attempts, but a correct code is *not* deleted yet.
    await otpStore.verifyNonConsuming(phone, otp);

    const link = await FamilyLink.findOne({ invitedPhone: phone, status: 'invited' })
        .sort({ invitedAt: -1 })
        .populate('patient', 'user name');

    if (!link) {
        // Reaching this point proves control of the phone, so revealing that the
        // invitation is gone cannot leak anything to a third party.
        throw new FamilyError(404, 'FAMILY_INVITE_NOT_FOUND', 'No pending invitation was found');
    }

    const user = await User.findOne({
        authPhone: phone,
        role: 'Patient',
        isActive: true,
        status: 'Approved',
    }).select('_id firstName lastName');

    // D2: Inside verifyClaim, only after otpStore.verifyNonConsuming succeeds, query
    // User.findOne({ phone }).lean() and Patient.findOne({ user: existingUser._id }).lean().
    // If a self Patient already exists for phone when attempting to claim a managed profile,
    // or if a full registered self patient account already exists for an invite, reject with
    // 409 PHONE_ALREADY_REGISTERED with instructions to use POST /api/family/invites instead.
    if (user) {
        const selfPatient = await Patient.findOne({ user: user._id }).select('_id user').lean();
        if (selfPatient && link.patient && !link.patient.user && !selfPatient._id.equals(link.patient._id)) {
            throw new FamilyError(
                409,
                'PHONE_ALREADY_REGISTERED',
                'This phone number is already registered to an existing patient account. Please use POST /api/family/invites instead.'
            );
        }
    }

    if (!user) {
        throw new FamilyError(404, 'FAMILY_CLAIM_ACCOUNT_REQUIRED', 'Create an account before claiming this profile');
    }

    const claimed = await runInTransaction(async (session) => {
        // Re-read inside the transaction: two concurrent claims must not both win.
        const fresh = await FamilyLink.findOne({ _id: link._id, status: 'invited' })
            .session(session)
            .populate('patient', 'user name');

        if (!fresh) {
            throw new FamilyError(409, 'FAMILY_ALREADY_CLAIMED', 'This invitation was already claimed');
        }

        // The claimer's own profile (auto-created at registration, if any).
        const own = await Patient.findOne({ user: user._id }).session(session).select('_id user');

        let targetId = fresh.patient?._id || null;
        let promoted = false;

        if (!targetId) {
            // Invitation without a profile: link the claimer's existing profile.
            if (!own) {
                throw new FamilyError(
                    409,
                    'FAMILY_CLAIM_PROFILE_REQUIRED',
                    'No patient profile is available for this account'
                );
            }
            targetId = own._id;
        } else if (!fresh.patient.user) {
            // Unclaimed managed profile: promote it to a real account profile when the
            // claimer has none. When they already do, keep that profile instead of
            // creating a second one that would violate the unique `user` index.
            if (!own) {
                // Scope claim promotion by managedBy: link.ownerUser and verify matchedCount.
                const result = await Patient.updateOne(
                    { _id: targetId, user: null, managedBy: fresh.ownerUser },
                    { $set: { user: user._id, managedBy: null, name: fresh.patient.name || displayName(user) } },
                    { session }
                );
                if (result.matchedCount !== 1) {
                    throw new FamilyError(409, 'FAMILY_PROFILE_CLAIMED', 'This profile has already been claimed or ownership changed');
                }
                promoted = true;
            } else if (!own._id.equals(targetId)) {
                targetId = own._id;
            }
        } else if (!own || !own._id.equals(fresh.patient._id)) {
            // A profile tied to a different account cannot be merged silently.
            throw new FamilyError(409, 'FAMILY_CLAIM_CONFLICT', 'This invitation belongs to another account');
        }

        const linkUpdateResult = await FamilyLink.updateOne(
            { _id: fresh._id, ownerUser: fresh.ownerUser, status: 'invited' },
            {
                $set: {
                    patient: targetId,
                    status: 'active',
                    acceptedAt: new Date(),
                    revokedAt: null,
                },
                // Invite secrets disappear the moment the consent is recorded.
                $unset: { invitedPhone: 1, inviteTokenHash: 1 },
            },
            { session }
        );

        if (linkUpdateResult.matchedCount !== 1) {
            throw new FamilyError(409, 'FAMILY_ALREADY_CLAIMED', 'This invitation was concurrently modified');
        }

        await writeAudit(
            {
                action: 'FAMILY_PROFILE_CLAIMED',
                performedBy: user._id,
                targetPatient: targetId,
                details: { relationship: fresh.relationship, promoted },
            },
            session
        );

        return { linkId: fresh._id, patientId: targetId, relationship: fresh.relationship, promoted };
    });

    // D1: delete the Redis key only after the transaction is durable. A failure
    // here does not undo the claim; the link is no longer 'invited', so a replay
    // cannot claim anything twice. We log the code only (never the phone/OTP).
    try {
        await otpStore.consume(phone);
    } catch (error) {
        logger.warn('Family claim OTP cleanup failed', { code: 'OTP_CLEANUP_FAILED', errorName: error.name });
    }

    return { ...claimed, status: 'active' };
}

/* ────────────────────────────────────────────────────────────────────────────
 * F6 — Permissions and revocation (Phase 6)
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * Change what a linked member may do.
 * D5(ii): Enforce Linked-Adult-Only Permission Updates.
 * Only the linked adult (String(link.patient.user) === String(actor.user._id)) can update permissions.
 * If ownerUser calls it, return 403 Forbidden.
 */
export async function updatePermissions(actor, linkId, requested) {
    if (!OBJECT_ID.test(String(linkId))) {
        throw new FamilyError(400, 'VALIDATION_ERROR', 'A valid family link id is required');
    }

    const link = await FamilyLink.findOne({
        _id: linkId,
        status: 'active',
    }).populate('patient', 'user name');

    if (!link) {
        throw new FamilyError(404, 'FAMILY_LINK_NOT_FOUND', 'Family link not found');
    }

    // Only the Linked Adult can update permissions. If ownerUser or anyone else calls, 403.
    const isLinkedAdult = link.patient?.user && String(link.patient.user) === String(actor.user._id);
    if (!isLinkedAdult) {
        throw new FamilyError(
            403,
            'NO_FAMILY_PERMISSION',
            'Only the linked adult can update permissions for this link'
        );
    }

    // Merge instead of replace: an omitted permission keeps its current value.
    const current = link.permissions?.toObject ? link.permissions.toObject() : link.permissions || {};
    const merged = { ...current };
    let changed = false;
    for (const key of PERMISSION_KEYS) {
        if (typeof requested?.[key] === 'boolean') {
            merged[key] = requested[key];
            changed = true;
        }
    }

    if (!changed) {
        throw new FamilyError(400, 'VALIDATION_ERROR', 'No permissions were supplied');
    }

    await runInTransaction(async (session) => {
        const updateResult = await FamilyLink.updateOne(
            { _id: link._id, status: 'active' },
            { $set: { permissions: merged } },
            { session }
        );

        if (updateResult.matchedCount !== 1) {
            throw new FamilyError(409, 'FAMILY_LINK_CONFLICT', 'Family link was concurrently modified');
        }

        await writeAudit(
            {
                action: 'FAMILY_PERMISSIONS_UPDATED',
                performedBy: actor.user._id,
                targetPatient: link.patient?._id || null,
                // Permissions are policy, not PII, so before/after is safe to record.
                details: { before: link.permissions, after: merged },
            },
            session
        );
    });

    return { linkId: link._id, permissions: merged };
}

/**
 * Revoke a family link.
 *
 * D4: Fix revokeLink so it checks whether the target Patient is an unclaimed
 * Managed Profile (!link.patient || link.patient.user === null), not link.status === 'invited'.
 * When link.patient.user === null, reject immediately with 409 Conflict and error code
 * MANAGED_PROFILE_NOT_REVOCABLE without detaching managedBy.
 */
export async function revokeLink(actor, linkId) {
    if (!OBJECT_ID.test(String(linkId))) {
        throw new FamilyError(400, 'VALIDATION_ERROR', 'A valid family link id is required');
    }

    const link = await FamilyLink.findOne({
        _id: linkId,
        ownerUser: actor.user._id,
    }).populate('patient', 'user managedBy name');

    if (!link) {
        throw new FamilyError(404, 'FAMILY_LINK_NOT_FOUND', 'Family link not found');
    }

    // D4: Unclaimed managed profile cannot be revoked; only linked adult profiles can be revoked.
    if (!link.patient || link.patient.user === null) {
        throw new FamilyError(
            409,
            'MANAGED_PROFILE_NOT_REVOCABLE',
            'Managed profiles cannot be revoked; they remain under guardian care until claimed'
        );
    }

    if (link.status === 'revoked') {
        throw new FamilyError(409, 'FAMILY_LINK_REVOKED', 'This family link is already revoked');
    }

    await runInTransaction(async (session) => {
        const updateResult = await FamilyLink.updateOne(
            { _id: link._id, ownerUser: actor.user._id, status: 'active' },
            {
                $set: { status: 'revoked', revokedAt: new Date() },
                $unset: { invitedPhone: 1 },
            },
            { session }
        );

        if (updateResult.matchedCount !== 1) {
            throw new FamilyError(409, 'FAMILY_LINK_CONFLICT', 'Family link was concurrently modified');
        }

        // Only detach a guardian from a profile that is still unclaimed; a claimed
        // profile belongs to its own account and must not be modified here.
        if (link.patient && !link.patient.user) {
            await Patient.updateOne(
                { _id: link.patient._id, user: null, managedBy: actor.user._id },
                { $set: { managedBy: null } },
                { session }
            );
        }

        await writeAudit(
            {
                action: 'FAMILY_LINK_REVOKED',
                performedBy: actor.user._id,
                targetPatient: link.patient?._id || null,
                details: { relationship: link.relationship, wasLinkedAdult: Boolean(link.patient?.user) },
            },
            session
        );
    });

    return { linkId: link._id, status: 'revoked' };
}
