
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

    // MinIO / Vault private object key
    fileKey: {
      type: String,
    },

    title: {
      type: String,
      trim: true,
      maxlength: 200,
      default: '',
    },

    originalFilename: { type: String, trim: true, maxlength: 180, default: '' },

    mimeType: {
      type: String,
      default: '',
    },

    fileSize: {
      type: Number,
      default: 0,
    },

    fileHash: {
      type: String,
      default: '',
      index: true,
    },

    storageBackend: {
      type: String,
      enum: ['s3', 'local', 'legacy'],
      default: 's3',
    },

    tags: [
      {
        type: String,
        trim: true,
        maxlength: 40,
      },
    ],

    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },

    ocrStatus: {
      type: String,
      enum: ['none', 'pending', 'processing', 'completed', 'failed'],
      default: 'none',
    },

    ocrError: {
      type: String,
      default: '',
    },

    ocrProcessedAt: {
      type: Date,
    },

    extractedValues: {
      type: mongoose.Schema.Types.Mixed,
      default: () => ({}),
    },

    abhaSync: {
      status: {
        type: String,
        enum: ['not_applicable', 'private', 'registered', 'shared', 'fetched', 'paused'],
        default: 'private',
      },
      careContextRef: { type: String, default: '' },
      hiType: { type: String, default: '' },
      fhirResourceType: { type: String, default: '' },
      fhirResourceId: { type: String, default: '' },
      sourceHipId: { type: String, default: '' },
      sourceHipName: { type: String, default: '' },
      syncedAt: { type: Date },
    },

    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: () => ({}),
    },
  },
  {
    timestamps: true,
  }
);

// Patient record listing & filtering optimization
medicalRecordSchema.index({
  patient: 1,
  createdAt: -1,
});
medicalRecordSchema.index({
  patient: 1,
  type: 1,
  createdAt: -1,
});
medicalRecordSchema.index({
  patient: 1,
  source: 1,
  createdAt: -1,
});
medicalRecordSchema.index({
  patient: 1,
  fileHash: 1,
});

const MedicalRecord =
  mongoose.models.MedicalRecord ||
  mongoose.model('MedicalRecord', medicalRecordSchema);

export default MedicalRecord;
