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
  actorRole: {
    type: String,
    default: '',
  },
  ipAddress: {
    type: String,
    default: '',
  },
  userAgent: {
    type: String,
    default: '',
  },
  metadata: {
    type: mongoose.Schema.Types.Mixed,
    default: () => ({}),
  },
  details: { 
    type: String 
  }
}, { timestamps: true });

auditLogSchema.index({ targetPatient: 1, createdAt: -1 });
auditLogSchema.index({ recordId: 1, createdAt: -1 });
auditLogSchema.index({ action: 1, createdAt: -1 });

const AuditLog = mongoose.models.AuditLog || mongoose.model('AuditLog', auditLogSchema);
export default AuditLog;