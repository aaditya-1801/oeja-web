import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema({
  recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  message: { type: String, required: true },
  type: { type: String, enum: ['Appointment', 'Prescription', 'System', 'RecordAccessRequest', 'RecordAccessResponse', 'Emergency', 'RekhaChat', 'RekhaChatReady'], default: 'System' },
  isRead: { type: Boolean, default: false }, 
  relatedId: { type: mongoose.Schema.Types.ObjectId } 
}, { timestamps: true });

notificationSchema.index({ recipient: 1, type: 1, relatedId: 1, isRead: 1 });

const Notification = mongoose.model('Notification', notificationSchema);
export default Notification;