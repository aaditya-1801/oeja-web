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
      // Keeping this from your original code
      required: false, // Set to false temporarily to prevent errors if older patients don't have it
    },
    bloodGroup: {
      type: String,
      // Added '' so it doesn't crash if the dropdown is left blank
      enum: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', ''],
      default: ''
    },
    // --> ADDED: Medical History Field <--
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
        default: 'India' 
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
    // Note: Massive data like Medical Records, Prescriptions, and Lab Reports 
    // have their own separate files in your architecture to prevent this document from getting too heavy!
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

const Patient = mongoose.model('Patient', patientSchema);

export default Patient;
