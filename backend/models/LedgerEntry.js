import mongoose from 'mongoose';

const rekhaAccounts = [
  'RAZORPAY_CLEARING', 'CUSTOMER_FUNDS_HELD', 'HELPER_PAYABLE',
  'PLATFORM_COMMISSION_REVENUE', 'PROVIDER_FEE_EXPENSE',
  'CUSTOMER_REFUND_PAYABLE', 'HELPER_RECOVERABLE', 'BANK_SETTLEMENT',
];
const scanCategories = ['payment_received', 'refund_issued', 'reviewer_payout', 'platform_fee'];

// The collection serves two existing ledgers. Rekha rows use immutable,
// integer-paise journal lines. Legacy OejaScan rows retain their existing
// transaction/category/amount shape so the existing scan workflow keeps
// reading and writing its records without being coerced into Rekha accounting.
const schema = new mongoose.Schema({
  journal: { type: mongoose.Schema.Types.ObjectId, ref: 'LedgerJournal', immutable: true },
  lineNumber: {
    type: Number,
    min: 1,
    validate: Number.isSafeInteger,
    immutable: true,
    required() { return Boolean(this.journal); },
  },
  transactionId: { type: String, trim: true, index: true, required() { return !this.journal; } },
  case: { type: mongoose.Schema.Types.ObjectId, ref: 'ScanCase', index: true },
  payment: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment' },
  account: {
    type: String,
    required: true,
    validate: {
      validator(value) {
        return this.journal
          ? rekhaAccounts.includes(value)
          : typeof value === 'string' && value.trim().length > 0;
      },
      message: 'Ledger account is invalid for this ledger type.',
    },
    immutable: true,
  },
  side: {
    type: String,
    enum: ['debit', 'credit'],
    immutable: true,
    required() { return Boolean(this.journal); },
  },
  type: {
    type: String,
    enum: ['debit', 'credit'],
    required() { return !this.journal; },
  },
  category: {
    type: String,
    enum: scanCategories,
    required() { return !this.journal; },
  },
  amountPaise: {
    type: Number,
    min: 1,
    validate: Number.isSafeInteger,
    immutable: true,
    required() { return Boolean(this.journal); },
  },
  amount: { type: Number, required() { return !this.journal; } },
  currency: { type: String, enum: ['INR'], default: 'INR', immutable: true },
  memo: { type: String, maxlength: 240, default: '', immutable: true },
  notes: { type: String },
}, { timestamps: true, versionKey: false, strict: 'throw', autoIndex: false });

schema.index({ journal: 1, lineNumber: 1 }, { unique: true, name: 'uq_ledger_entry_journal_line', partialFilterExpression: { journal: { $exists: true } } });
schema.index({ account: 1, journal: 1 }, { name: 'ix_ledger_entry_account' });

schema.pre('save', function appendOnly() {
  if (!this.isNew) throw new Error('Ledger entries are append-only.');
  if (this.journal && !this.$session()?.inTransaction?.()) {
    throw new Error('Ledger entry inserts require an active transaction.');
  }
});

for (const operation of ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace', 'deleteOne', 'deleteMany', 'findOneAndDelete']) {
  schema.pre(operation, function appendOnly() { throw new Error('Ledger entries are append-only.'); });
}
schema.pre('bulkWrite', function appendOnly() { throw new Error('Ledger entries are append-only.'); });
schema.pre('insertMany', function appendOnly(next, documents) {
  if (documents.some((document) => document.journal)) {
    return next(new Error('Rekha ledger entries must be appended through the transaction-enforcing ledger service.'));
  }
  return next();
});

export default mongoose.models.LedgerEntry || mongoose.model('LedgerEntry', schema);
