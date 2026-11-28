import mongoose from 'mongoose';
import { SHARED_CAPACITY_DEPARTMENT_KEY } from '../constants/rekha.js';

const rekhaSlotInventorySchema = new mongoose.Schema({
  hospital: { type: mongoose.Schema.Types.ObjectId, ref: 'Hospital', required: true },
  date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  slotStart: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
  offsetMinutes: { type: Number, required: true, min: -840, max: 840 },
  departmentKey: { type: String, required: true, default: SHARED_CAPACITY_DEPARTMENT_KEY },
  activeBookingIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'RekhaBooking' }],
}, { timestamps: true, autoIndex: false });

rekhaSlotInventorySchema.index({ hospital: 1, date: 1, slotStart: 1, offsetMinutes: 1, departmentKey: 1 }, { unique: true });

export default mongoose.models.RekhaSlotInventory || mongoose.model('RekhaSlotInventory', rekhaSlotInventorySchema);
