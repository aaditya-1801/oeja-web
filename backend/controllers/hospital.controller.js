import Hospital from '../models/Hospital.js';
import Partner from '../models/Partner.js';
import RekhaBooking from '../models/RekhaBooking.js';
import logger from '../utils/logger.js';
import mongoose from 'mongoose';
import { getAuditRequestId } from '../services/adminAuditEvent.service.js';
import { makeHospitalAuditOutboxEvent } from '../services/rekhaAdminAuditOutbox.service.js';
import { SHARED_CAPACITY_DEPARTMENT_KEY } from '../constants/rekha.js';

const configurationFields = new Set(['timeZone', 'departments', 'opdHours', 'rekhaEnabled', 'bookingConfig']);
const privateHospitalFields = '+bookingActivitySeq +bookingReservations +auditOutbox';
const safeHospital = (hospital) => {
  const result = hospital?.toObject ? hospital.toObject() : { ...hospital };
  delete result.bookingActivitySeq;
  delete result.bookingReservations;
  delete result.auditOutbox;
  return result;
};

const publicFields = 'name partnerType address location timeZone departments opdHours gates rekhaEnabled hfrId bookingConfig';
const clientError = (error) => process.env.NODE_ENV === 'production' ? 'Internal Server Error' : error.message;

export const validHospitalOperationalConfig = (data) => {
  const config = data.bookingConfig;
  if (!Array.isArray(data.opdHours) || new Set(data.opdHours.map((day) => day.dayOfWeek)).size !== data.opdHours.length) return false;
  for (const day of data.opdHours) {
    const intervals = [...(day.intervals || [])].sort((a, b) => a.start.localeCompare(b.start));
    for (let index = 0; index < intervals.length; index += 1) {
      if (intervals[index].start >= intervals[index].end || (index && intervals[index - 1].end > intervals[index].start)) return false;
    }
  }
  const departments = data.departments || [];
  const departmentNames = departments.map((department) => department.name.toLowerCase());
  if (departments.some((department) => department.name.toLowerCase() === SHARED_CAPACITY_DEPARTMENT_KEY)) return false;
  if ((config?.departmentCapacities || []).some((item) => item.departmentName.toLowerCase() === SHARED_CAPACITY_DEPARTMENT_KEY)) return false;
  if (new Set(departmentNames).size !== departmentNames.length) return false;
  if ((config?.departmentCapacities || []).some((item) => !departments.some((department) => department.name === item.departmentName))) return false;
  if (new Set((config?.departmentCapacities || []).map((item) => item.departmentName.toLowerCase())).size !== (config?.departmentCapacities || []).length) return false;
  if (new Set((config?.visitDurations || []).map((item) => item.code)).size !== (config?.visitDurations || []).length) return false;
  if (config?.slotIntervalMinutes && (config.visitDurations || []).some((duration) => duration.minutes % config.slotIntervalMinutes !== 0)) return false;
  try { new Intl.DateTimeFormat('en-US', { timeZone: data.timeZone }).format(); } catch { return false; }
  if (data.rekhaEnabled !== true) return true;
  if (data.partnerType && !['Hospital', 'Clinic'].includes(data.partnerType)) return false;
  if (!config?.slotIntervalMinutes || !config?.defaultSlotCapacity || !config?.visitDurations?.length || !departments.some((department) => department.enabled) || !data.opdHours.some((day) => day.intervals?.length)) return false;
  return true;
};

export const listHospitals = async (req, res) => {
  try {
    const filter = { rekhaEnabled: true };
    const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';
    if (search) {
      const words = search.split(/\s+/);
      const fields = ['name', 'address.city', 'address.state', 'address.pinCode', 'departments.name'];
      filter.$and = words.map((word) => {
        const literal = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return { $or: fields.map((field) => ({ [field]: { $regex: literal, $options: 'i' } })) };
      });
    }
    const hospitals = await Hospital.find(filter).select(publicFields).sort({ name: 1 }).lean();
    res.json({ hospitals });
  } catch (error) {
    logger.error('listHospitals failed', { error });
    res.status(500).json({ message: clientError(error) });
  }
};

export const getHospital = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.hospitalId)) return res.status(404).json({ message: 'Hospital not found' });
    const hospital = await Hospital.findOne({ _id: req.params.hospitalId, rekhaEnabled: true }).select(publicFields).lean();
    if (!hospital) return res.status(404).json({ message: 'Hospital not found' });
    res.json({ hospital });
  } catch (error) {
    logger.error('getHospital failed', { hospitalId: req.params.hospitalId, error });
    res.status(500).json({ message: clientError(error) });
  }
};

export const listHospitalsForAdmin = async (_req, res) => {
  try {
    const hospitals = await Hospital.find().sort({ name: 1, _id: 1 }).lean();
    res.set('Cache-Control', 'private, no-store').json({
      hospitals: hospitals.map((hospital) => ({
        ...hospital,
        rekhaEligible: !hospital.partnerType || ['Hospital', 'Clinic'].includes(hospital.partnerType),
        rekhaReady: validHospitalOperationalConfig({ ...hospital, rekhaEnabled: true }),
      })),
    });
  }
  catch (error) { logger.error('listHospitalsForAdmin failed', { error }); res.status(500).json({ message: clientError(error) }); }
};

export const createHospital = async (req, res) => {
  try {
    if (!validHospitalOperationalConfig(req.body)) return res.status(400).json({ message: 'Configure valid booking hours, durations, interval, capacity, and timezone before enabling Rekha.' });
    if (req.body.partner && !await Partner.exists({ _id: req.body.partner })) return res.status(400).json({ message: 'Partner not found.' });
    const hospitalPayload = { ...req.body, location: { type: 'Point', coordinates: [req.body.location.longitude, req.body.location.latitude] } };
    delete hospitalPayload.location.latitude; delete hospitalPayload.location.longitude;
    const requestId = getAuditRequestId(req);
    const auditOutbox = [makeHospitalAuditOutboxEvent({ adminActorId: req.user._id, action: 'HOSPITAL_CREATED', requestId, changedFields: Object.keys(req.body) })];
    if (hospitalPayload.rekhaEnabled) auditOutbox.push(makeHospitalAuditOutboxEvent({ adminActorId: req.user._id, action: 'REKHA_ENABLED', requestId, changedFields: ['rekhaEnabled'] }));
    const hospital = await Hospital.create({ ...hospitalPayload, auditOutbox });
    res.status(201).json({ hospital: safeHospital(hospital) });
  } catch (error) {
    logger.error('createHospital failed', { adminId: req.user?._id, error });
    res.status(500).json({ message: clientError(error) });
  }
};

export const updateHospital = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.hospitalId)) return res.status(404).json({ message: 'Hospital not found' });
    const current = await Hospital.findById(req.params.hospitalId).select(privateHospitalFields);
    if (!current) return res.status(404).json({ message: 'Hospital not found' });
    const payload = { ...req.body };
    if (Object.keys(payload).length === 1 && payload.rekhaEnabled === current.rekhaEnabled) {
      return res.json({ hospital: safeHospital(current) });
    }
    if (payload.rekhaEnabled && current.partnerType && !['Hospital', 'Clinic'].includes(current.partnerType)) {
      return res.status(400).json({ message: 'Only hospital and clinic facilities can offer Rekha visits.' });
    }
    if (payload.location) payload.location = { type: 'Point', coordinates: [payload.location.longitude, payload.location.latitude] };
    const currentPlain = current.toObject();
    if (payload.address) payload.address = { ...currentPlain.address, ...payload.address };
    if (payload.bookingConfig) payload.bookingConfig = { ...currentPlain.bookingConfig, ...payload.bookingConfig };
    const next = { ...currentPlain, ...payload };
    for (const field of ['location', 'departments', 'opdHours', 'gates']) if (payload[field]) next[field] = payload[field];
    if (!validHospitalOperationalConfig(next)) return res.status(400).json({ message: 'Configure valid booking hours, durations, interval, capacity, and timezone before enabling Rekha.' });
    if (req.body.partner && !await Partner.exists({ _id: req.body.partner })) return res.status(400).json({ message: 'Partner not found.' });
    const requestId = getAuditRequestId(req);
    const changedFields = Object.keys(payload);
    const operationalChange = changedFields.some((field) => configurationFields.has(field));
    if (operationalChange) {
      const hasActiveBookings = await RekhaBooking.exists({ hospital: current._id, $or: [
        { capacityReservationState: { $in: ['reserving', 'held', 'compensating', 'releasing'] } },
        { status: 'confirmed' },
      ] });
      if (hasActiveBookings || current.bookingReservations?.length) return res.status(409).json({ message: 'Operational configuration cannot change while bookings are active or reservations are in progress.' });
    }
    const wasEnabled = current.rekhaEnabled;
    const events = [makeHospitalAuditOutboxEvent({ adminActorId: req.user._id, action: 'HOSPITAL_UPDATED', requestId, changedFields })];
    if (Object.hasOwn(payload, 'rekhaEnabled') && wasEnabled !== payload.rekhaEnabled) events.push(makeHospitalAuditOutboxEvent({ adminActorId: req.user._id, action: payload.rekhaEnabled ? 'REKHA_ENABLED' : 'REKHA_DISABLED', requestId, changedFields: ['rekhaEnabled'] }));
    const filter = { _id: current._id };
    if (operationalChange) {
      const sequence = current.bookingActivitySeq || 0;
      filter.bookingActivitySeq = sequence || { $in: [0, null] };
      filter.$or = [{ bookingReservations: { $size: 0 } }, { bookingReservations: null }];
    }
    // Keep the embedded durable outbox bounded so an audit sink outage cannot
    // grow a Hospital document without limit. The event and change remain one write.
    filter.$expr = { $lte: [{ $size: { $ifNull: ['$auditOutbox', []] } }, 1000 - events.length] };
    const updated = await Hospital.findOneAndUpdate(filter, { $set: payload, $inc: { bookingActivitySeq: 1 }, $push: { auditOutbox: { $each: events } } }, { new: true, runValidators: true }).select(privateHospitalFields);
    if (!updated) return res.status(409).json({ message: 'Hospital changed concurrently or a booking reservation began. Reload and retry.' });
    res.json({ hospital: safeHospital(updated) });
  } catch (error) {
    logger.error('updateHospital failed', { hospitalId: req.params.hospitalId, adminId: req.user?._id, error });
    res.status(500).json({ message: clientError(error) });
  }
};
