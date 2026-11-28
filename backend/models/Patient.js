import mongoose from 'mongoose';

const patientSchema = new mongoose.Schema(
  {
    oejaId: { type: String, match: /^[0-9A-HJKMNP-TV-Z]{10}$/ },
    // This creates the 1-to-1 relationship with the base User account.
    // It is optional now: a managed profile (a child, or an adult relative who
    // has not claimed it yet) exists before any account is attached to it.
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: false,
      // A function default guarantees `null` is stored (Mongoose ignores a bare
      // `null` default), which the partial index relies on.
      default: () => null,
    },

    // Display name for profiles that have no linked User document yet.
    // Populated profiles keep using the User's first/last name instead.
    name: {
      type: String,
      trim: true,
      maxlength: 120,
    },

    // Distinguishes a child/dependent profile from a linked adult.
    // Stored as a hint for profiles without a date of birth; API reads derive
    // the current value from `dateOfBirth` so it flips automatically at 18.
    isMinor: {
      type: Boolean,
      default: false,
    },

    // The guardian account that manages this profile while `user` is null.
    // Cleared on claim or revoke so a stale manager can never keep access.
    managedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    dateOfBirth: {
      type: Date,
      required: false,
    },
    bloodGroup: {
      type: String,
      enum: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', ''],
      default: '',
    },
    medicalHistory: {
      type: String,
      default: '',
    },
    address: {
      street: String,
      city: String,
      state: String,
      zipCode: String,
      country: {
        type: String,
        default: 'India',
      },
    },
    emergencyContact: {
      name: String,
      relationship: String,
      phone: String,
    },
    allergies: [
      {
        type: String,
      },
    ],
    // ── Oeja Rekha Patient Care & ABHA Fields ───────────────────────────────
    mobilityNeeds: {
      type: String,
      enum: ['independent', 'walking_aid', 'wheelchair', 'stretcher', 'other', ''],
      default: '',
    },
    languagePreference: {
      type: String,
      trim: true,
      maxlength: 60,
      default: '',
    },
    healthNotes: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    smsUpdatesPhone: {
      type: String,
      trim: true,
      maxlength: 20,
      default: '',
    },
    abhaAddress: {
      type: String,
      trim: true,
      maxlength: 120,
      default: '',
    },
    abhaNumber: {
      type: String,
      trim: true,
      maxlength: 30,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

patientSchema.index({ oejaId: 1 }, { unique: true, partialFilterExpression: { oejaId: { $type: 'string' } } });
// Uniqueness only applies to profiles that are actually attached to an account.
// Managed (unclaimed) profiles all share `user: null`, so a plain unique index
// would allow exactly one such profile platform-wide.
patientSchema.index({ user: 1 }, { unique: true, partialFilterExpression: { user: { $type: 'objectId' } } });
// "All profiles this guardian manages" is a first-class query.
patientSchema.index({ managedBy: 1 });

const Patient = mongoose.models.Patient || mongoose.model('Patient', patientSchema);

export default Patient;
