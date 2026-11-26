import mongoose from 'mongoose';

const timelineItemSchema = new mongoose.Schema({
  note: { type: String, required: true, trim: true, maxlength: 1000 },
  actorUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  actorRole: { type: String, enum: ['Helper', 'Patient', 'Admin', 'System'], required: true },
  occurredAt: { type: Date, default: Date.now },
}, { _id: false });

const rekhaEmergencyIncidentSchema = new mongoose.Schema({
  booking: { type: mongoose.Schema.Types.ObjectId, ref: 'RekhaBooking', required: true, index: true },
  helper: { type: mongoose.Schema.Types.ObjectId, ref: 'Helper', default: null },
  triggeredByUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  triggeredByRole: { type: String, enum: ['Helper', 'Patient'], required: true },
  called108First: { type: Boolean, required: true, default: false },
  called108At: { type: Date, default: null },
  gps: {
    lat: { type: Number, default: null },
    lng: { type: Number, default: null },
  },
  description: { type: String, trim: true, maxlength: 1500, default: 'Medical emergency during Rekha hospital trip' },
  severity: { type: String, enum: ['critical', 'high'], default: 'critical' },
  status: {
    type: String,
    enum: ['active', 'ops_coordinating', 'ambulance_dispatched', 'resolved'],
    default: 'active',
    index: true,
  },
  opsTimeline: { type: [timelineItemSchema], default: [] },
  resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  resolvedAt: { type: Date, default: null },
  heroNominated: { type: Boolean, default: false },
}, { timestamps: true });

export default mongoose.models.RekhaEmergencyIncident || mongoose.model('RekhaEmergencyIncident', rekhaEmergencyIncidentSchema);
