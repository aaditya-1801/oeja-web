import mongoose from 'mongoose';

/**
 * Relationships a patient may declare with a family member.
 * A closed enum keeps free-text values out of authorization decisions: only
 * these values can ever reach `actingFor`, audit logs or the UI.
 */
export const FAMILY_RELATIONSHIPS = [
  'child',
  'parent',
  'spouse',
  'sibling',
  'guardian',
  'dependent',
  'other',
];

/**
 * Permissions granted by the owner to a family context.
 * Deny-by-default for all operations: viewing records, booking, and managing profile
 * all default to false unless explicitly granted.
 */
const permissionsSchema = new mongoose.Schema(
  {
    viewRecords: { type: Boolean, default: false },
    bookAppointments: { type: Boolean, default: false },
    manageProfile: { type: Boolean, default: false },
  },
  { _id: false } // Embedded value object — it never needs its own identifier.
);

/**
 * FamilyLink is the single source of truth for "who may act for whom".
 * Keeping it in `models/` (instead of a new module folder) follows the MVC
 * layout used by every other domain in this project.
 */
const familyLinkSchema = new mongoose.Schema(
  {
    // The account that owns the relationship and pays attention to the profile.
    // Authorization always starts here; a link never grants the reverse right.
    ownerUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },

    // The dependent/linked profile this link points at. Null is allowed only
    // while an invitation to a phone number without an account is pending.
    patient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Patient',
      default: null,
    },

    relationship: {
      type: String,
      enum: FAMILY_RELATIONSHIPS,
      required: true,
    },

    // invited/pending -> active at claim time; declined and revoked are terminal states.
    status: {
      type: String,
      enum: ['invited', 'pending', 'active', 'declined', 'revoked'],
      default: 'active',
    },

    permissions: {
      type: permissionsSchema,
      default: () => ({}),
    },

    // Invite-only fields. `select: false` keeps the phone number out of every
    // ordinary query so it cannot leak through API payloads.
    invitedPhone: { type: String, select: false },

    invitedAt: { type: Date },
    respondedAt: { type: Date, default: null },
    acceptedAt: { type: Date },
    revokedAt: { type: Date },

    // Who created the link. Equal to ownerUser today, but stored separately so
    // staff-assisted links can be audited without guessing the author.
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// One link per (owner, profile). Re-inviting an existing relationship updates
// this document instead of inserting a duplicate, which is what makes the
// re-invite reset (D3) idempotent. The partial filter keeps pending invites
// (patient: null) out of the unique constraint.
familyLinkSchema.index(
  { ownerUser: 1, patient: 1 },
  { unique: true, partialFilterExpression: { patient: { $type: 'objectId' } } }
);

// Prevent duplicate active/pending invitations to the same unregistered phone number per owner.
familyLinkSchema.index(
  { ownerUser: 1, invitedPhone: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: { $in: ['invited', 'pending'] },
      invitedPhone: { $type: 'string' },
    },
  }
);

// Listing "my family circle" is always scoped to the owner and a status.
familyLinkSchema.index({ ownerUser: 1, status: 1 });

// Reverse lookup: "who has linked my profile, and may act for me".
familyLinkSchema.index({ patient: 1, status: 1 });

// A pending invite is looked up by phone when the invitee asks for an OTP.
familyLinkSchema.index({ invitedPhone: 1, status: 1 });

const FamilyLink = mongoose.model('FamilyLink', familyLinkSchema);

export default FamilyLink;
