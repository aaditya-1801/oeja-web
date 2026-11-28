import { safeSubscribe } from '../utils/eventBus.js';
import logger from '../utils/logger.js';

/**
 * Stub Research De-ID pipeline exclusion registry (Assumption A5).
 * Stores only patientId -> exclusion metadata (no PII) so the future research
 * cohort exporter can skip patients via `isExcludedFromResearch(patientId)`.
 */
const excludedResearchPatients = new Map();

let unsubscribe = null;

export const isExcludedFromResearch = (patientId) => excludedResearchPatients.has(String(patientId));

export const getResearchExclusionRecord = (patientId) =>
  excludedResearchPatients.get(String(patientId)) || null;

/**
 * Registers the Research De-ID `consent.withdrawn` subscriber (idempotent).
 */
export const registerResearchConsentSubscriber = () => {
  if (unsubscribe) return unsubscribe;

  unsubscribe = safeSubscribe('consent.withdrawn', 'research-consent-subscriber', async (payload) => {
    if (!payload || payload.type !== 'research') return;

    const patientId = String(payload.patientId);
    excludedResearchPatients.set(patientId, {
      version: payload.version,
      withdrawnAt: payload.withdrawnAt,
      excluded: true,
    });

    // Log structured non-PII exclusion event.
    logger.info('Patient excluded from research cohort following consent withdrawal', {
      subscriber: 'research-consent-subscriber',
      type: payload.type,
      version: payload.version,
      patientId,
    });
  });

  return unsubscribe;
};

export const resetResearchConsentSubscriberForTests = () => {
  if (unsubscribe) {
    unsubscribe();
    unsubscribe = null;
  }
  excludedResearchPatients.clear();
};
