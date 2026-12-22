import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  owner: { type: String, required: true },
  patient: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient' },
  guestUser: { type: mongoose.Schema.Types.ObjectId, ref: 'GuestUser' },
  doctor: { type: mongoose.Schema.Types.ObjectId, ref: 'Doctor', required: true },
  doctorName: String,
  specialty: String,
  symptoms: String,
  amount: { type: Number, required: true }, // INR paise
  demoReference: String,
  demoMethod: { type: String, enum: ['upi', 'card', 'netbanking'] },
  startsAt: Date,
  status: {
    type: String,
    enum: ['preparing', 'awaiting_payment', 'paid', 'confirming', 'confirmed', 'expired', 'cancelled'],
    default: 'preparing',
  },
  active: { type: Boolean, default: true },
  expiresAt: { type: Date, required: true },
  providerAttempted: { type: Boolean, default: false },
  paymentLinkId: String,
  paymentUrl: String,
  paymentId: String,
  meeting: {
    id: String, joinUrl: String, password: String,
  },
  lease: String,
  leaseUntil: Date,
}, { timestamps: true });

schema.index({ owner: 1, active: 1 }, { unique: true, partialFilterExpression: { active: true } });
schema.index({ doctor: 1, active: 1 }, { unique: true, partialFilterExpression: { active: true } });
schema.index({ owner: 1, createdAt: -1 });
schema.index({ owner: 1, demoReference: 1 }, {
  unique: true, partialFilterExpression: { demoReference: { $type: 'string' } },
});
schema.index({ paymentId: 1 }, { unique: true, partialFilterExpression: { paymentId: { $type: 'string' } } });

export default mongoose.model('AskDocCheckout', schema);
