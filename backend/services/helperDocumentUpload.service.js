import crypto from 'node:crypto';
import { storePrivateDocument } from './privateObjectStorage.service.js';
import { createPrivateDocumentKey } from './rekhaLocalPrivateStorage.service.js';
import {
  createCleanupJournal,
  completeCleanupJournal,
  queueCleanupJournal,
} from './privateObjectCleanup.service.js';
import logger from '../utils/logger.js';

const safeDocumentName = (name) => name.replace(/[\\/\0]/g, '_').slice(0, 160) || 'document';

export const createHelperDocumentUploadService = ({
  store = storePrivateDocument,
  createJournal = createCleanupJournal,
  completeJournal = completeCleanupJournal,
  queueJournal = queueCleanupJournal,
  loggerImpl = logger,
  uuid = crypto.randomUUID,
} = {}) => async ({ userId, helperId, files }) => {
  const plannedDocuments = files.map(({ documentType, file }) => ({
    documentType,
    file,
    objectKey: createPrivateDocumentKey(userId, documentType, uuid()),
  }));

  // Persist intended keys before sending any object to S3. If a PUT succeeds
  // but its response is lost, the pending journal still knows what to delete.
  const journal = await createJournal({
    userId,
    helperId,
    objectKeys: plannedDocuments.map(({ objectKey }) => objectKey),
  });

  try {
    const documents = [];
    for (const { documentType, file, objectKey } of plannedDocuments) {
      await store({ key: objectKey, buffer: file.buffer, contentType: file.mimetype });
      documents.push({
        documentType,
        objectKey,
        originalName: safeDocumentName(file.originalname),
        contentType: file.mimetype,
        size: file.size,
        submittedAt: new Date(),
      });
    }
    return {
      documents,
      cleanupJournalId: journal._id,
      complete: () => completeJournal(journal._id),
    };
  } catch (error) {
    try {
      await queueJournal(journal._id, error);
    } catch (cleanupError) {
      loggerImpl.error('Helper document cleanup journal could not be processed immediately', {
        cleanupId: journal._id,
        error: cleanupError,
      });
    }
    throw error;
  }
};

export const uploadHelperDocuments = createHelperDocumentUploadService();
