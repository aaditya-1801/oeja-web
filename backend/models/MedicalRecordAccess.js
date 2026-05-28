import mongoose from 'mongoose';

const medicalRecordAccessSchema = new mongoose.Schema({
  doctor: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'Doctor', 
    required: true 
  },
  patient: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'Patient', 
    required: true 
  },
  status: { 
    type: String, 
    enum: ['Pending', 'Approved', 'Rejected'], 
    default: 'Pending' 
  },
  requestedAt: { 
    type: Date, 
    default: Date.now 
  },
  respondedAt: { 
    type: Date 
  }
}, { timestamps: true });

const MedicalRecordAccess = mongoose.model('MedicalRecordAccess', medicalRecordAccessSchema);
export default MedicalRecordAccess;