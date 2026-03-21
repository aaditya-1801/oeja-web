import mongoose from 'mongoose';

const medicalRecordSchema = new mongoose.Schema(
  {
    patient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Patient',
      required: true,
    },
    doctor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Doctor',
      required: true,
    },
    appointment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Appointment',
      // Optional: links this record to a specific booking
    },
    recordType: {
      type: String,
      enum: ['Prescription', 'Visit Note', 'Lab Result'],
      default: 'Prescription',
    },
    diagnosis: {
      type: String,
      required: true,
    },
    // The Digital Prescription Array
    medications: [
      {
        name: { type: String, required: true },
        dosage: { type: String, required: true }, // e.g., "500mg"
        frequency: { type: String, required: true }, // e.g., "Twice a day"
        duration: { type: String, required: true }, // e.g., "5 days"
      }
    ],
    doctorNotes: {
      type: String,
      default: '',
    }
  },
  { timestamps: true }
);

const MedicalRecord = mongoose.model('MedicalRecord', medicalRecordSchema);

export default MedicalRecord;