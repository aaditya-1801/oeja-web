import { assertRekhaIndexesReady } from '../services/rekhaDatabaseReadiness.service.js';

export const requireRekhaIndexes = async (_req, res, next) => {
  try { await assertRekhaIndexesReady(); next(); }
  catch (error) {
    res.status(503).json({ message: 'Rekha booking is not ready until its required database indexes are installed.', code: error.code || 'REKHA_DATABASE_NOT_READY' });
  }
};
