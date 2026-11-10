import mongoose from 'mongoose';

const ledgerEntrySchema = new mongoose.Schema(
  {
    transactionId: {
      type: String,
      required: true,
      index: true,
    },
    case: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ScanCase',
      index: true,
    },
    payment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Payment',
    },
    type: {
      type: String,
      enum: ['debit', 'credit'],
      required: true,
    },
    category: {
      type: String,
      enum: ['payment_received', 'refund_issued', 'reviewer_payout', 'platform_fee'],
      required: true,
    },
    account: {
      type: String,
      required: true, // 'cash_clearing', 'revenue_scan', 'refund_payable', 'radiologist_clearing'
    },
    amount: {
      type: Number,
      required: true,
    },
    currency: {
      type: String,
      default: 'INR',
    },
    notes: {
      type: String,
    },
  },
  { timestamps: true }
);

const LedgerEntry = mongoose.model('LedgerEntry', ledgerEntrySchema);
export default LedgerEntry;
