import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  booking: { type: mongoose.Schema.Types.ObjectId, ref: 'RekhaBooking', required: true, immutable: true },
  helper: { type: mongoose.Schema.Types.ObjectId, ref: 'Helper', required: true },
  eligibleHelpers: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Helper' }], default: undefined },
  excludedHelpers: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Helper' }], default: [] },
  declinedHelpers: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Helper' }], default: [] },
  sequence: { type: Number, required: true, min: 1, max: 3, validate: Number.isSafeInteger, immutable: true },
  state: { type: String, enum: ['offered', 'accepted', 'declined', 'expired'], required: true, default: 'offered' },
  offeredAt: { type: Date, required: true, immutable: true },
  expiresAt: { type: Date, required: true, immutable: true },
  respondedAt: { type: Date, default: null },
  respondedByUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  requestId: { type: String, required: true, maxlength: 128, immutable: true },
}, { timestamps: true, versionKey: false, strict: 'throw', autoIndex: false });

schema.index({ booking: 1, helper: 1 }, { unique: true, name: 'uq_rekha_offer_booking_helper' });
schema.index({ booking: 1, sequence: 1 }, { unique: true, name: 'uq_rekha_offer_booking_sequence' });
schema.index({ booking: 1 }, { unique: true, partialFilterExpression: { state: 'offered' }, name: 'uq_rekha_offer_active_booking' });
schema.index({ helper: 1, state: 1, expiresAt: 1 }, { name: 'ix_rekha_offer_helper_active' });

export default mongoose.models.RekhaAssignmentOffer || mongoose.model('RekhaAssignmentOffer', schema);
