import express from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import {
  requireLab, getLabOperations, createLabBooking, updateLabBooking, attachLabReport, getLabReportLink,
} from '../controllers/labBooking.controller.js';
import { validateRequest } from '../middleware/validate.middleware.js';
import { createLabBookingSchema, updateLabBookingSchema } from '../validations/labBooking.validation.js';

const router = express.Router();
const handle = (handler) => (req, res, next) => handler(req, res, next).catch(next);
const validId = (req, res, next) => {
  if (!mongoose.isObjectIdOrHexString(req.params.id)) return res.status(400).json({ message: 'Invalid booking ID.' });
  return next();
};
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0 },
}).single('file');
const parseReport = (req, res, next) => upload(req, res, (error) => {
  if (error?.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ message: 'Reports must be 5 MB or smaller.' });
  if (error) return res.status(400).json({ message: 'Upload one PDF, JPEG, or PNG report.' });
  return next();
});

router.use(handle(requireLab));
router.get('/operations', handle(getLabOperations));
router.post('/bookings', validateRequest(createLabBookingSchema), handle(createLabBooking));
router.patch('/bookings/:id/status', validId, validateRequest(updateLabBookingSchema), handle(updateLabBooking));
router.post('/bookings/:id/report', validId, parseReport, handle(attachLabReport));
router.get('/bookings/:id/report', validId, handle(getLabReportLink));

export default router;
