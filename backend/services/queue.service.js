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
  }

  enqueue(jobType, payload, options = {}) {
    const jobId = `${jobType}-${Date.now()}-${Math.random().toString(36).substring(7)}`;
    const maxRetries = Number(options.maxRetries ?? 2);
    this.jobs.set(jobId, {
      status: 'queued',
      jobType,
      payload,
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

<<<<<<< HEAD
        case 'scan.deliver': {
          await deliveryService.deliverCase(payload.caseId);
          break;
        }

        // Task 6: ABDM gateway callbacks. Dynamic import avoids a circular import with abdmCallback.service.
        case 'abdm.callback': {
          const { processCallback } = await import('./abdmCallback.service.js');
          await processCallback(payload);
          break;
        }

=======
>>>>>>> origin/dev
        default:
          logger.warn(`Unknown job type: ${jobType}`);
      }

      if (jobRecord) jobRecord.status = 'completed';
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
      logger.error(`[Queue] Error processing ${jobType}:`, { error: err.message, stack: err.stack });
    }
  }

  getJobStatus(jobId) {
    return this.jobs.get(jobId) || { status: 'unknown' };
  }
}

const queueService = new QueueService();
export default queueService;
