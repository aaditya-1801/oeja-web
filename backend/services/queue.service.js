/**
 * queue.service.js
 * Resilient asynchronous pipeline coordinator with retries & automatic in-process execution.
 * Supports Build Plan clinical pipeline (`scan.process_clinical`, `scan.deliver`)
 * and retains legacy AI job types for backward compatibility.
 */

import ingestService from './ingest.service.js';
import preparerService from './preparer.service.js';
import dispatcherService from './dispatcher.service.js';
import deliveryService from './delivery.service.js';
import logger from '../utils/logger.js';

class QueueService {
  constructor() {
    this.jobs = new Map();
    this.activeKeys = new Map();
  }

  /**
   * Enqueues a job. With options.dedupeKey, a second request for the same key returns the
   * already queued or running job instead of starting another one.
   */
  enqueue(jobType, payload, options = {}) {
    const { dedupeKey } = options;
    if (dedupeKey && this.activeKeys.has(dedupeKey)) return this.activeKeys.get(dedupeKey);
    const jobId = `${jobType}-${Date.now()}-${Math.random().toString(36).substring(7)}`;
    const maxRetries = Number(options.maxRetries ?? 2);
    if (dedupeKey) this.activeKeys.set(dedupeKey, jobId);
    this.jobs.set(jobId, {
      status: 'queued',
      jobType,
      payload,
      dedupeKey,
      attempts: 0,
      maxRetries,
      createdAt: new Date(),
    });

    setImmediate(async () => {
      await this.processJob(jobId, jobType, payload);
    });

    return jobId;
  }

  async processJob(jobId, jobType, payload) {
    const jobRecord = this.jobs.get(jobId);
    if (jobRecord) {
      jobRecord.status = 'processing';
      jobRecord.attempts += 1;
    }

    try {
      logger.info(`[Queue] Starting pipeline task: ${jobType}`, { payload, attempt: jobRecord?.attempts || 1 });

      switch (jobType) {
        case 'scan.process_clinical': {
          await ingestService.processClinicalCase(payload.caseId, {
            skipIdentityPause: Boolean(payload.skipIdentityPause),
            actorUser: payload.actorUser || null,
            actorRole: payload.actorRole || 'system',
          });
          break;
        }

        case 'scan.deliver': {
          await deliveryService.deliverCase(payload.caseId);
          break;
        }

        // Legacy job types retained for backward compatibility
        case 'scan.ingest': {
          await ingestService.processCase(payload.caseId);
          break;
        }

        case 'scan.prepare_and_dispatch': {
          const prepRes = await preparerService.prepareCase(payload.caseId);
          if (prepRes.success) {
            await dispatcherService.dispatchCase(payload.caseId);
          }
          break;
        }

        case 'scan.dispatch': {
          await dispatcherService.dispatchCase(payload.caseId);
          break;
        }

        default:
          logger.warn(`Unknown job type: ${jobType}`);
      }

      if (jobRecord) jobRecord.status = 'completed';
      this.releaseKey(jobRecord);
      logger.info(`[Queue] Finished pipeline task: ${jobType}`, { jobId });
    } catch (err) {
      if (jobRecord && jobRecord.attempts <= jobRecord.maxRetries) {
        jobRecord.status = 'retrying';
        jobRecord.lastError = err.message;
        const backoffMs = 500 * jobRecord.attempts;
        logger.warn(`[Queue] Retrying ${jobType} in ${backoffMs}ms (attempt ${jobRecord.attempts})`, {
          error: err.message,
        });
        const retryTimer = setTimeout(() => {
          this.processJob(jobId, jobType, payload);
        }, backoffMs);
        retryTimer.unref();
        return;
      }

      if (jobRecord) {
        jobRecord.status = 'failed';
        jobRecord.error = err.message;
      }
      this.releaseKey(jobRecord);
      logger.error(`[Queue] Error processing ${jobType}:`, { error: err.message, stack: err.stack });
    }
  }

  releaseKey(jobRecord) {
    if (jobRecord?.dedupeKey) this.activeKeys.delete(jobRecord.dedupeKey);
  }

  getJobStatus(jobId) {
    return this.jobs.get(jobId) || { status: 'unknown' };
  }
}

const queueService = new QueueService();
export default queueService;
