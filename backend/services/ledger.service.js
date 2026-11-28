import mongoose from 'mongoose';
import LedgerJournal from '../models/LedgerJournal.js';
import LedgerEntry from '../models/LedgerEntry.js';
import { canonicalLedgerIdentity } from '../utils/ledgerIdentity.js';

export const validateBalancedJournal = ({ sourceType, amountPaise, entries }) => {
  if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) throw new Error('Journal amount must be positive integer paise.');
  if (!Array.isArray(entries) || entries.length < 2) throw new Error('A ledger journal requires at least two entries.');
  if (sourceType === 'payment_capture') {
    if (entries.length !== 2) throw new Error('A captured payment must have exactly two ledger entries.');
    const debit = entries.filter((entry) => entry.side === 'debit');
    const credit = entries.filter((entry) => entry.side === 'credit');
    if (debit.length !== 1 || credit.length !== 1
      || debit[0].account !== 'RAZORPAY_CLEARING'
      || credit[0].account !== 'CUSTOMER_FUNDS_HELD'
      || debit[0].amountPaise !== amountPaise || credit[0].amountPaise !== amountPaise) {
      throw new Error('Capture journal must debit clearing and credit customer funds held for the captured amount.');
    }
  }
  let debits = 0;
  let credits = 0;
  for (const entry of entries) {
    if (!Number.isSafeInteger(entry.amountPaise) || entry.amountPaise <= 0) throw new Error('Ledger entries must use positive integer paise.');
    if (entry.side === 'debit') debits += entry.amountPaise;
    else if (entry.side === 'credit') credits += entry.amountPaise;
    else throw new Error('Ledger entry side must be debit or credit.');
  }
  if (debits !== credits || debits !== amountPaise) throw new Error('Ledger journal debits and credits must balance to the journal amount.');
  return true;
};

// Foundation primitive only; provider capture/refund operations are intentionally not implemented here.
export const appendLedgerJournal = async ({ journal, entries, session, JournalModel = LedgerJournal, EntryModel = LedgerEntry }) => {
  if (!session?.inTransaction?.()) throw new Error('Ledger writes require an active MongoDB transaction session.');
  validateBalancedJournal({ sourceType: journal.sourceType, amountPaise: journal.amountPaise, entries });
  const identity = canonicalLedgerIdentity(journal);
  const [savedJournal] = await JournalModel.create([{ ...journal, ...identity, lineCount: entries.length }], { session });
  await EntryModel.create(entries.map((entry, index) => ({ ...entry, journal: savedJournal._id, lineNumber: index + 1, currency: 'INR' })), { session, ordered: true });
  return savedJournal;
};

export const withMongoTransaction = async (callback) => {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => { result = await callback(session); }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
    return result;
  } finally { await session.endSession(); }
};
