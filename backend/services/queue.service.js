/**
 * queue.service.js
 * In-process asynchronous queue & pipeline coordinator with automatic fallback.
 * Allows execution of scan.ingest, scan.route, scan.prepare, scan.dispatch, and scan.deliver.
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

  /**
   * Enqueue job asynchronously (non-blocking)
   */
  enqueue(jobType, payload) {
    const jobId = `${jobType}-${Date.now()}-${Math.random().toString(36).substring(7)}`;
    this.jobs.set(jobId, { status: 'queued', jobType, payload, createdAt: new Date() });

    // Execute in next tick to avoid blocking the HTTP request thread
    setImmediate(async () => {
      await this.processJob(jobId, jobType, payload);
    });

    return jobId;
  }

  async processJob(jobId, jobType, payload) {
    const jobRecord = this.jobs.get(jobId);
    if (jobRecord) jobRecord.status = 'processing';

    try {
      logger.info(`[Queue] Starting pipeline task: ${jobType}`, { payload });

      switch (jobType) {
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

        default:
          logger.warn(`Unknown job type: ${jobType}`);
      }

      if (jobRecord) jobRecord.status = 'completed';
      logger.info(`[Queue] Finished pipeline task: ${jobType}`, { jobId });
    } catch (err) {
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
