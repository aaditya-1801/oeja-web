import PrivateObjectCleanup from '../models/PrivateObjectCleanup.js';
import Helper from '../models/Helper.js';
import User from '../models/User.js';
import { deletePrivateDocument } from './privateObjectStorage.service.js';
import logger from '../utils/logger.js';

const BASE_RETRY_DELAY_MS = 1_000;
const MAX_RETRY_DELAY_MS = 60 * 60 * 1000;
const configuredPositiveInteger = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

export const createPrivateObjectCleanupService = ({
  CleanupModel = PrivateObjectCleanup,
  HelperModel = Helper,
  UserModel = User,
  deleteObject = deletePrivateDocument,
  loggerImpl = logger,
  now = Date.now,
} = {}) => {
  const createCleanupJournal = ({ userId, helperId, objectKeys }) => CleanupModel.create({
    user: userId,
    helper: helperId,
    objectKeys,
    state: 'Uploading',
    nextAttemptAt: new Date(now()),
  });

  const completeCleanupJournal = async (cleanupId) => {
    const result = await CleanupModel.updateOne(
      { _id: cleanupId, state: 'Uploading' },
      { $set: { state: 'Complete' } },
    );
    if (result.matchedCount !== 1) throw new Error('Unable to finalize Helper upload cleanup journal.');
    await CleanupModel.deleteOne({ _id: cleanupId, state: 'Complete' }).catch((error) => {
      loggerImpl.warn('Completed private object journal could not be removed', { cleanupId, error });
    });
  };

  const processCleanupJournal = async (cleanupId) => {
    const journal = await CleanupModel.findById(cleanupId).select('+objectKeys');
    if (!journal) return true;

    const errors = [];
    try {
      await HelperModel.deleteOne({ _id: journal.helper });
      await UserModel.deleteOne({ _id: journal.user });
    } catch (error) {
      errors.push(error);
    }

    for (const key of journal.objectKeys) {
      try {
        await deleteObject(key);
      } catch (error) {
        errors.push(error);
      }
    }

    if (errors.length === 0) {
      await CleanupModel.deleteOne({ _id: journal._id });
      return true;
    }

    const attempts = journal.attempts + 1;
    const delay = Math.min(BASE_RETRY_DELAY_MS * (2 ** Math.min(attempts, 10)), MAX_RETRY_DELAY_MS);
    await CleanupModel.updateOne(
      { _id: journal._id },
      {
        $set: {
          state: 'Pending',
          attempts,
          nextAttemptAt: new Date(now() + delay),
          lastError: String(errors[0]?.name || 'Private document cleanup failed').slice(0, 100),
        },
      },
    );
    loggerImpl.error('Private document cleanup remains queued', { cleanupId: journal._id, attempts });
    return false;
  };

  const queueCleanupJournal = async (cleanupId, error) => {
    await CleanupModel.updateOne(
      { _id: cleanupId },
      {
        $set: {
          state: 'Pending',
          nextAttemptAt: new Date(now()),
          lastError: String(error?.name || 'Helper registration failed').slice(0, 100),
        },
      },
    );
    return processCleanupJournal(cleanupId);
  };

  const processDuePrivateObjectCleanups = async () => {
    const current = new Date(now());
    const staleAgeMs = configuredPositiveInteger(process.env.REKHA_UPLOAD_JOURNAL_STALE_MS, 10 * 60 * 1000);
    const staleUploads = new Date(current.getTime() - staleAgeMs);
    const journals = await CleanupModel.find({
      $or: [
        { state: 'Pending', nextAttemptAt: { $lte: current } },
        { state: 'Uploading', createdAt: { $lte: staleUploads } },
        { state: 'Complete', createdAt: { $lte: staleUploads } },
      ],
    }).select('_id').limit(20);

    for (const { _id } of journals) {
      const journal = await CleanupModel.findById(_id).select('state');
      if (journal?.state === 'Complete') {
        await CleanupModel.deleteOne({ _id, state: 'Complete' });
        continue;
      }
      await CleanupModel.updateOne({ _id, state: 'Uploading' }, { $set: { state: 'Pending' } });
      await processCleanupJournal(_id);
    }
  };

  const startWorker = () => {
    const run = () => processDuePrivateObjectCleanups().catch((error) => {
      loggerImpl.error('Private object cleanup worker failed', { error });
    });
    void run();
    const intervalMs = configuredPositiveInteger(process.env.REKHA_UPLOAD_CLEANUP_INTERVAL_MS, 60_000);
    const timer = setInterval(run, intervalMs);
    timer.unref();
    return timer;
  };

  return {
    createCleanupJournal,
    completeCleanupJournal,
    queueCleanupJournal,
    processCleanupJournal,
    processDuePrivateObjectCleanups,
    startWorker,
  };
};

const cleanupService = createPrivateObjectCleanupService();
export const createCleanupJournal = (...args) => cleanupService.createCleanupJournal(...args);
export const completeCleanupJournal = (...args) => cleanupService.completeCleanupJournal(...args);
export const queueCleanupJournal = (...args) => cleanupService.queueCleanupJournal(...args);
export const processDuePrivateObjectCleanups = (...args) => cleanupService.processDuePrivateObjectCleanups(...args);
export const startPrivateObjectCleanupWorker = (...args) => cleanupService.startWorker(...args);
