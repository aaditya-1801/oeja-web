import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema({
  recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  title: { type: String, trim: true, maxlength: 160, default: '' },
  message: { type: String, required: true, trim: true, maxlength: 1000 },
  type: {
    type: String,
    enum: [
      'Appointment',
      'Prescription',
      'System',
      'RecordAccessRequest',
      'RecordAccessResponse',
      'Emergency',
      'RekhaBooking',
      'RekhaOffer',
      'RekhaChat',
      'RekhaCall',
      'RekhaJobClosure',
      'RekhaEmergency',
    ],
    default: 'System',
  },
  priority: { type: String, enum: ['normal', 'high', 'critical'], default: 'normal' },
  isRead: { type: Boolean, default: false },
  relatedId: { type: mongoose.Schema.Types.ObjectId },
  actionUrl: { type: String, trim: true, maxlength: 300, default: '' },
  meta: { type: mongoose.Schema.Types.Mixed, default: undefined },
}, { timestamps: true });

notificationSchema.index({ recipient: 1, createdAt: -1 });
notificationSchema.index({ recipient: 1, isRead: 1 });

const Notification = mongoose.models.Notification || mongoose.model('Notification', notificationSchema);
export default Notification;