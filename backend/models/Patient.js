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
patientSchema.index({ user: 1 }, { unique: true });

const Patient = mongoose.model('Patient', patientSchema);

export default Patient;
