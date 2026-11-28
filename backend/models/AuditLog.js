import mongoose from 'mongoose';

const auditLogSchema = new mongoose.Schema({
  action: { 
    type: String, 
    required: true 
  },
  performedBy: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'User', 
    required: false 
  },
  performedByGuest: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'GuestUser',
    required: false
  },
  targetPatient: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'Patient' 
  },
  recordId: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'MedicalRecord' 
  },
  details: { 
    type: String 
  }
}, { timestamps: true });

const AuditLog = mongoose.model('AuditLog', auditLogSchema);
export default AuditLog;

