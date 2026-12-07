import express from 'express';
import mongoose from 'mongoose';
import {
  requirePharmacy, getPharmacyOperations, addPharmacyStock, updatePharmacyStock,
  createPharmacyOrder, updatePharmacyOrder,
} from '../controllers/pharmacy.controller.js';
import { validateRequest } from '../middleware/validate.middleware.js';
import {
  addPharmacyStockSchema, updatePharmacyStockSchema, createPharmacyOrderSchema, updatePharmacyOrderSchema,
} from '../validations/pharmacy.validation.js';

const router = express.Router();
const handle = (handler) => (req, res, next) => handler(req, res, next).catch(next);
const validId = (req, res, next) => {
  if (!mongoose.isObjectIdOrHexString(req.params.id)) return res.status(400).json({ message: 'Invalid item or order ID.' });
  return next();
};

router.use(handle(requirePharmacy));
router.get('/operations', handle(getPharmacyOperations));
router.post('/stock', validateRequest(addPharmacyStockSchema), handle(addPharmacyStock));
router.patch('/stock/:id', validId, validateRequest(updatePharmacyStockSchema), handle(updatePharmacyStock));
router.post('/orders', validateRequest(createPharmacyOrderSchema), handle(createPharmacyOrder));
router.patch('/orders/:id/status', validId, validateRequest(updatePharmacyOrderSchema), handle(updatePharmacyOrder));

export default router;
