import { createHash } from 'node:crypto';

export const LEDGER_SOURCE_TYPES = Object.freeze([
  'payment_capture', 'refund', 'allocation', 'provider_fee', 'settlement',
]);

export const canonicalLedgerIdentity = ({ sourceType, sourceId }) => {
  if (!LEDGER_SOURCE_TYPES.includes(sourceType)) {
    throw new Error('Ledger source type is invalid.');
  }
  if (typeof sourceId !== 'string') throw new Error('Ledger source ID must be a string.');
  const normalizedSourceId = sourceId.trim();
  if (!normalizedSourceId || normalizedSourceId.length > 160) {
    throw new Error('Ledger source ID must contain 1 to 160 non-whitespace characters.');
  }
  const digest = createHash('sha256').update(normalizedSourceId, 'utf8').digest('hex');
  const sourceKey = `ledger:${sourceType}:${digest}`;
  if (sourceKey.length > 240) throw new Error('Canonical ledger source key exceeds its storage limit.');
  return { sourceType, sourceId: normalizedSourceId, sourceKey };
};
