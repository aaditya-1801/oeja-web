
import mongoose from 'mongoose';

const medicalRecordSchema = new mongoose.Schema(
  {
    // patient relationship
    patient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Patient',
      required: true,
    },

    // doctor and appointment relationships
    doctor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Doctor',
      required: false,
    },

    appointment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Appointment',
    },

    // ==================================
    // LEGACY FIELDS 
    // ==================================

    fileUrl: {
      type: String,
    },

    recordType: {
      type: String,
      enum: [
        'Prescription',
        'Visit Note',
        'Lab Result',
        'Uploaded Document',
      ],
      default: 'Prescription',
    },

    diagnosis: {
      type: String,
      default: '',
    },

    medications: [
      {
        name: { type: String, required: true },
        dosage: { type: String, required: true },
        frequency: { type: String, required: true },
        duration: { type: String, required: true },
      },
    ],

    doctorNotes: {
      type: String,
      default: '',
    },

    condition: {
      type: String,
      default: '',
    },

    notes: {
      type: String,
      default: '',
    },

    // ==================================
    // NEW VAULT FIELDS
    // ==================================

    type: {
      type: String,
      enum: [
        'Report',
        'Prescription',
        'Lab',
        'Discharge',
        'Bill',
        'Photo',
      ],
    },

    source: {
      type: String,
      enum: [
        'upload',
        'rekha',
        'scan',
        'care',
        'abdm',
        'partner',
      ],
    },

    // MinIO object key 
    fileKey: {
      type: String,
    },

    
    extractedValues: {
      type: mongoose.Schema.Types.Mixed,
      default: () => ({}),
    },
  },
  {
    timestamps: true,
  }
);

// Patient record listing optimization
medicalRecordSchema.index({
  patient: 1,
  createdAt: -1,
});

const MedicalRecord =
  mongoose.models.MedicalRecord ||
  mongoose.model('MedicalRecord', medicalRecordSchema);

export default MedicalRecord;
