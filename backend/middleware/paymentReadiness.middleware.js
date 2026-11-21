import { assertPaymentInfrastructureReady } from '../services/paymentDatabaseReadiness.service.js';

export const requirePaymentInfrastructureReady = async (_req, res, next) => {
  try { await assertPaymentInfrastructureReady(); next(); }
  catch (error) {
    res.status(503).json({
      message: 'Rekha pricing administration is unavailable until the payment database migration and transaction checks pass.',
      code: error.code || 'PAYMENT_DATABASE_NOT_READY',
    });
  }
};
