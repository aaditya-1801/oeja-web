// models/MedicalRecord.js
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
      required: false,   
    },
    appointment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Appointment',
    },
    fileUrl: {
      type: String,
    },
    recordType: {
      type: String,
      enum: ['Prescription', 'Visit Note', 'Lab Result', 'Uploaded Document'],
      default: 'Prescription',
    },
    diagnosis: {
      type: String,
      required: false,   
      default: '',
    },
    medications: [
      {
        name: { type: String, required: true },
        dosage: { type: String, required: true },
        frequency: { type: String, required: true },
        duration: { type: String, required: true },
      }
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
    }
  },
  { timestamps: true }
);

const MedicalRecord = mongoose.model('MedicalRecord', medicalRecordSchema);
export default MedicalRecord;