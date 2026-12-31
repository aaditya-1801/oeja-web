import mongoose from 'mongoose';

// Registration documents are stored privately. `publicId` identifies the object; `url` only exists on legacy
// records created before private delivery and is replaced by a short-lived signed link when an admin reviews it.
const privateDocumentFields = {
  url: String,
  publicId: String,
  resourceType: { type: String, enum: ['image', 'raw'] },
  deliveryType: { type: String, enum: ['upload', 'authenticated'] },
  format: String,
  uploadedAt: Date,
};

const doctorSchema = new mongoose.Schema(
  {
    // The 1-to-1 relationship with the base User account for authentication
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    specialization: {
      type: String,
      required: [true, 'Specialization is required (e.g., Cardiologist, General Physician)'],
      trim: true,
    },
    
    // ---> MEDICAL REGISTRATION INFO <---
    medicalRegistrationNumber: {
      type: String,
      required: [true, 'Medical Registration Number is required'],
      unique: true,
      trim: true,
    },
    
    // ---> CLINIC/HOSPITAL INFO <---
    designation: {
      type: String,
      trim: true
    },
    clinicName: {
      type: String,
      required: [function () { return !this.consultationModes?.length || this.consultationModes.includes('Offline'); }, 'Clinic/Hospital Name is required'],
      trim: true
    },
    clinicAddress: {
      type: String,
      required: [function () { return !this.consultationModes?.length || this.consultationModes.includes('Offline'); }, 'Clinic/Hospital Address is required'],
      trim: true
    },
    clinicLatitude: { type: Number, min: -90, max: 90 },
    clinicLongitude: { type: Number, min: -180, max: 180 },
    workingLocation: {
      type: String,
      trim: true
    },
    // ---------------------------

    qualifications: [
      {
        degree: {
          type: String,
          enum: ['MBBS', 'MD', 'MS', 'DM', 'MCh', 'DNB', 'Other'],
          required: true
        },
        institution: String,
        yearCompleted: Number,
      }
    ],
    experienceYears: {
      type: Number,
      required: [true, 'Years of Experience is required'],
      min: 0,
    },
    // The sole rate, or the online base rate when both modes are offered.
    // Older dual-mode doctors share that rate until a clinic fee is set.
    clinicConsultationFee: { type: Number, min: 0 },
    consultationFee: {
      type: Number,
      required: [true, 'Consultation fee is required'],
      min: 0,
    },
    profileSetupCompletedAt: Date,
    profilePhoto: { type: String, default: '' },
    spokenLanguages: [{ type: String, trim: true, maxlength: 50 }],
    clinicConsultationFee: { type: Number, min: 0 },
    appointmentExtra5Fee: { type: Number, min: 0 },
    appointmentExtra10Fee: { type: Number, min: 0 },
    bio: {
      type: String,
      trim: true,
    },
    
    // ---> REGISTRATION DOCUMENTS <---
    registrationDocuments: {
      medicalLicense: { ...privateDocumentFields },
      degreeCertificate: { ...privateDocumentFields },
      governmentIdProof: { ...privateDocumentFields }
    },
    
    // ---> VERIFICATION & APPROVAL STATUS <---
    verificationStatus: {
      type: String,
      enum: ['Pending', 'Under Review', 'Approved', 'Rejected'],
      default: 'Pending'
    },
    verificationRejectionReason: {
      type: String,
      default: null
    },
    verificationNotes: {
      type: String,
      default: null
    },
    
    isVerified: {
      type: Boolean,
      default: false, 
    },
    partner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Partner',
    },
    averageRating: {
      type: Number,
      default: 0,
    },
    totalReviews: {
      type: Number,
      default: 0,
    },
    
    // ---> AVAILABILITY & SCHEDULING SYSTEM <---
    slotDuration: {
      type: Number,
      default: 30, 
    },
    availability: [
      {
        day: {
          type: String,
          enum: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
        },
        isAvailable: {
          type: Boolean,
          default: false,
        },
        startTime: {
          type: String,
          default: '09:00',
        },
        endTime: {
          type: String,
          default: '17:00',
        },
      }
    ],
    // How patients may consult this doctor: 'Online' (video) and/or 'Offline' (visit the clinic).
    consultationModes: {
      type: [String],
      enum: ['Online', 'Offline'],
      default: ['Online', 'Offline'],
    },
    isOnline: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

// Pre-save middleware to automatically generate all 7 days if they don't exist yet
doctorSchema.pre('save', function (next) {
  if (this.isNew && (!this.availability || this.availability.length === 0)) {
    const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    this.availability = days.map(day => ({
      day,
      isAvailable: false,
      startTime: '09:00',
      endTime: '17:00'
    }));
  }
  next();
});

const Doctor = mongoose.model('Doctor', doctorSchema);

export default Doctor;