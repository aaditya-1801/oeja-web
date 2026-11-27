import mongoose from 'mongoose';

const rekhaWorkerPayoutSchema = new mongoose.Schema({
  helper: { type: mongoose.Schema.Types.ObjectId, ref: 'Helper', required: true, index: true },
  periodStart: { type: Date, required: true },
  periodEnd: { type: Date, required: true },
  cycleDays: { type: Number, min: 7, max: 31, default: 30 },
  bookingsCount: { type: Number, min: 0, default: 0 },
  bookingIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'RekhaBooking' }],
  grossEarningsPaise: { type: Number, min: 0, default: 0 },
  platformFeePaise: { type: Number, min: 0, default: 0 },
  penaltiesDeductedPaise: { type: Number, min: 0, default: 0 },
  netPayoutPaise: { type: Number, min: 0, default: 0 },
  currency: { type: String, enum: ['INR'], default: 'INR' },
  status: { type: String, enum: ['pending', 'processing', 'paid'], default: 'pending', index: true },
  payoutReference: { type: String, trim: true, maxlength: 120, default: '' },
  paidAt: { type: Date, default: null },
  processedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  notes: { type: String, trim: true, maxlength: 500, default: '' },
}, { timestamps: true });

export default mongoose.models.RekhaWorkerPayout || mongoose.model('RekhaWorkerPayout', rekhaWorkerPayoutSchema);
