import mongoose from 'mongoose';

const patientSchema = new mongoose.Schema(
  {
    oejaId: { type: String, match: /^[0-9A-HJKMNP-TV-Z]{10}$/ },
    // This creates the 1-to-1 relationship with the base User account
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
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
    // DEPRECATED (Task 7): AbhaLink is now the source of truth for a patient's ABHA.
    // These two fields are kept only as a mirror for older readers (e.g. Rekha booking)
    // and are written by services/abha.service.js. Do not write them anywhere else.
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
    abhaVerified: {
      type: Boolean,
      default: false,
    },
    abhaVerifiedAt: {
      type: Date,
      default: null,
    },
    abhaLinkMode: {
      type: String,
      enum: ['sandbox', 'mock', ''],
      default: '',
    },
    abhaAutoShareTypes: {
      type: [String],
      default: () => ['Report', 'Prescription', 'Lab', 'Discharge'],
    },
  },
  {
    timestamps: true,
  }
);

patientSchema.index({ oejaId: 1 }, { unique: true, partialFilterExpression: { oejaId: { $type: 'string' } } });
patientSchema.index({ user: 1 }, { unique: true });

const Patient = mongoose.models.Patient || mongoose.model('Patient', patientSchema);

export default Patient;
