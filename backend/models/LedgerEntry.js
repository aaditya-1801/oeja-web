import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  journal: { type: mongoose.Schema.Types.ObjectId, ref: 'LedgerJournal', required: true, immutable: true },
  lineNumber: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
  account: { type: String, enum: ['RAZORPAY_CLEARING', 'CUSTOMER_FUNDS_HELD', 'HELPER_PAYABLE', 'PLATFORM_COMMISSION_REVENUE', 'PROVIDER_FEE_EXPENSE', 'CUSTOMER_REFUND_PAYABLE', 'HELPER_RECOVERABLE', 'BANK_SETTLEMENT'], required: true, immutable: true },
  side: { type: String, enum: ['debit', 'credit'], required: true, immutable: true },
  amountPaise: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
  currency: { type: String, enum: ['INR'], required: true, default: 'INR', immutable: true },
  memo: { type: String, maxlength: 240, default: '', immutable: true },
}, { timestamps: false, versionKey: false, strict: 'throw', autoIndex: false });

schema.index({ journal: 1, lineNumber: 1 }, { unique: true, name: 'uq_ledger_entry_journal_line' });
schema.index({ account: 1, journal: 1 }, { name: 'ix_ledger_entry_account' });
schema.pre('save', function appendOnly() {
  if (!this.isNew) throw new Error('Ledger entries are append-only.');
  if (!this.$session()?.inTransaction?.()) throw new Error('Ledger entry inserts require an active transaction.');
});
for (const operation of ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace', 'deleteOne', 'deleteMany', 'findOneAndDelete']) {
  schema.pre(operation, function appendOnly() { throw new Error('Ledger entries are append-only.'); });
}
schema.pre('bulkWrite', function appendOnly() { throw new Error('Ledger entries are append-only.'); });
schema.pre('insertMany', function appendOnly(_next) { throw new Error('Ledger entries must be appended through the transaction-enforcing ledger service.'); });

export default mongoose.models.LedgerEntry || mongoose.model('LedgerEntry', schema);
