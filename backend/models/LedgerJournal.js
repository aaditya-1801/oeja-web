import mongoose from 'mongoose';
import { canonicalLedgerIdentity } from '../utils/ledgerIdentity.js';

const schema = new mongoose.Schema({
  sourceKey: { type: String, required: true, maxlength: 240, immutable: true },
  sourceType: { type: String, enum: ['payment_capture', 'refund', 'allocation', 'provider_fee', 'settlement'], required: true, immutable: true },
  sourceId: { type: String, required: true, maxlength: 160, immutable: true },
  booking: { type: mongoose.Schema.Types.ObjectId, ref: 'RekhaBooking', default: null, immutable: true },
  payment: { type: mongoose.Schema.Types.ObjectId, ref: 'RekhaPayment', default: null, immutable: true },
  amountPaise: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
  currency: { type: String, enum: ['INR'], required: true, default: 'INR', immutable: true },
  lineCount: { type: Number, required: true, min: 2, validate: Number.isSafeInteger, immutable: true },
  state: { type: String, enum: ['posted'], required: true, default: 'posted', immutable: true },
  postedAt: { type: Date, required: true, default: Date.now, immutable: true },
}, { timestamps: false, versionKey: false, strict: 'throw', autoIndex: false });

schema.index({ sourceKey: 1 }, { unique: true, name: 'uq_ledger_journal_source' });
schema.index({ sourceType: 1, sourceId: 1 }, { unique: true, name: 'uq_ledger_journal_business_event' });
schema.index({ booking: 1, postedAt: -1 }, { name: 'ix_ledger_journal_booking' });
schema.pre('validate', function validateCaptureLineCount(next) {
  if (this.sourceType === 'payment_capture' && this.lineCount !== 2) return next(new Error('A captured payment journal must have exactly two entries.'));
  if (this.isNew) {
    try {
      if (!this.$session()?.inTransaction?.()) return next(new Error('Ledger journal inserts require an active transaction.'));
      const identity = canonicalLedgerIdentity(this);
      if (this.sourceId !== identity.sourceId || this.sourceKey !== identity.sourceKey) {
        return next(new Error('Ledger journal identity must use its canonical business-event key.'));
      }
    } catch (error) { return next(error); }
  }
  next();
});
schema.pre('save', function appendOnly() { if (!this.isNew) throw new Error('Ledger journals are append-only.'); });
for (const operation of ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace', 'deleteOne', 'deleteMany', 'findOneAndDelete']) {
  schema.pre(operation, function appendOnly() { throw new Error('Ledger journals are append-only.'); });
}
schema.pre('bulkWrite', function appendOnly() { throw new Error('Ledger journals are append-only.'); });
schema.pre('insertMany', function appendOnly(_next) { throw new Error('Ledger journals must be appended through the transaction-enforcing ledger service.'); });

export default mongoose.models.LedgerJournal || mongoose.model('LedgerJournal', schema);
