import { safeSubscribe } from '../utils/eventBus.js';
import logger from '../utils/logger.js';

/**
 * Stub ABHA revocation registry (Assumption A5).
 * Stores only patientId -> revocation metadata (no PII) so a future ABHA
 * sync module can query `isAbhaSyncHalted(patientId)` immediately.
 */
const haltedAbhaPatients = new Map();

let unsubscribe = null;

export const isAbhaSyncHalted = (patientId) => haltedAbhaPatients.has(String(patientId));

export const getAbhaRevocationRecord = (patientId) =>
    haltedAbhaPatients.get(String(patientId)) || null;

/**
 * Registers the ABHA `consent.withdrawn` subscriber (idempotent).
 */
export const registerAbhaConsentSubscriber = () => {
    if (unsubscribe) return unsubscribe;

    unsubscribe = safeSubscribe('consent.withdrawn', 'abha-consent-subscriber', async (payload) => {
        if (!payload || payload.type !== 'abha_share') return;

        const patientId = String(payload.patientId);
        haltedAbhaPatients.set(patientId, {
            version: payload.version,
            withdrawnAt: payload.withdrawnAt,
            halted: true,
        });

        // Log structured non-PII revocation event.
        logger.info('ABHA sync halted following consent withdrawal', {
            subscriber: 'abha-consent-subscriber',
            type: payload.type,
            version: payload.version,
            patientId,
        });
    });

    return unsubscribe;
};

export const resetAbhaConsentSubscriberForTests = () => {
    if (unsubscribe) {
        unsubscribe();
        unsubscribe = null;
    }
    haltedAbhaPatients.clear();
};
