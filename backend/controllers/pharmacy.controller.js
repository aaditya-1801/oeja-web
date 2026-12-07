import mongoose from 'mongoose';
import Partner from '../models/Partner.js';
import { PharmacyOrder, PharmacyStock } from '../models/PharmacyOperations.js';
import { getIO } from '../sockets/index.js';
import logger from '../utils/logger.js';

const ACTIVE = ['new', 'accepted', 'progress'];
const PREVIOUS = { accepted: 'new', progress: 'accepted', done: 'progress', declined: 'new' };
const STOCK_FIELDS = 'name quantity reorderLevel';
const ORDER_FIELDS = 'reference kind fulfillment deliveryAddress lines status createdAt updatedAt';

class OrderConflict extends Error {}

function notifyChange(userId) {
  try {
    getIO().to(String(userId)).emit('pharmacy.operations-changed');
  } catch (error) {
    logger.debug('Could not broadcast pharmacy update', { errorName: error.name });
  }
}

export async function requirePharmacy(req, res, next) {
  const pharmacy = await Partner.findOne({
    user: req.user._id,
    partnerType: { $in: ['Pharmacy', 'Chemist'] },
    verificationStatus: { $ne: 'Rejected' },
    $or: [{ isVerified: true }, { verificationStatus: 'Fully Operational' }],
  }).select('chemistDetails').lean();
  if (!pharmacy) return res.status(403).json({ message: 'A verified pharmacy account is required.' });
  req.pharmacy = pharmacy;
  return next();
}

export async function getPharmacyOperations(req, res) {
  const pharmacy = req.pharmacy._id;
  const [stock, active, closed] = await Promise.all([
    PharmacyStock.find({ pharmacy }).select(STOCK_FIELDS).sort({ nameKey: 1 }).lean(),
    PharmacyOrder.find({ pharmacy, status: { $in: ACTIVE } }).select(ORDER_FIELDS).sort({ createdAt: 1, _id: 1 }).lean(),
    PharmacyOrder.find({ pharmacy, status: { $in: ['done', 'declined'] } }).select(ORDER_FIELDS).sort({ createdAt: -1, _id: -1 }).limit(50).lean(),
  ]);
  return res.json({
    stock, orders: [...active, ...closed],
    homeDeliveryAvailable: req.pharmacy.chemistDetails?.homeDeliveryAvailable === true,
  });
}

export async function addPharmacyStock(req, res) {
  const { quantity, reorderLevel } = req.body;
  const name = req.body.name.replace(/\s+/g, ' ');
  const nameKey = name.normalize('NFKC').toLowerCase();
  try {
    const stock = await PharmacyStock.create({ pharmacy: req.pharmacy._id, name, nameKey, quantity, reorderLevel });
    notifyChange(req.user._id);
    return res.status(201).json({ id: stock._id });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'This item is already in stock. Adjust its quantity from the stock list.' });
    throw error;
  }
}

export async function updatePharmacyStock(req, res) {
  const { delta, expectedQuantity, reorderLevel } = req.body;
  const filter = { _id: req.params.id, pharmacy: req.pharmacy._id };
  const nextQuantity = expectedQuantity + delta;
  if (delta !== undefined && (nextQuantity < 0 || nextQuantity > 99999)) {
    return res.status(400).json({ message: 'The new quantity is outside the allowed range.' });
  }
  const canAdjust = delta === undefined ? {} : { quantity: expectedQuantity };
  const update = delta === undefined ? { $set: { reorderLevel } } : { $inc: { quantity: delta } };
  const updated = await PharmacyStock.updateOne({ ...filter, ...canAdjust }, update);
  if (!updated.matchedCount) {
    if (!await PharmacyStock.exists(filter)) return res.status(404).json({ message: 'Stock item not found.' });
    return res.status(409).json({ message: 'Stock changed or the new quantity is outside the allowed range.' });
  }
  notifyChange(req.user._id);
  return res.sendStatus(204);
}

export async function createPharmacyOrder(req, res) {
  const pharmacy = req.pharmacy._id;
  const { requestKey, reference, kind, fulfillment, deliveryAddress, lines } = req.body;
  const previous = await PharmacyOrder.findOne({ pharmacy, requestKey }).select('_id').lean();
  if (previous) return res.status(200).json({ id: previous._id });
  if (fulfillment === 'delivery' && !req.pharmacy.chemistDetails?.homeDeliveryAvailable) {
    return res.status(409).json({ message: 'Home delivery is turned off for this pharmacy.' });
  }

  const stock = await PharmacyStock.find({ pharmacy, _id: { $in: lines.map((line) => line.stockId) } })
    .select('name').lean();
  if (stock.length !== lines.length) return res.status(400).json({ message: 'Choose stock items from this pharmacy.' });
  const stockNames = new Map(stock.map(({ _id, name }) => [String(_id), name]));

  try {
    const order = await PharmacyOrder.create({
      pharmacy, requestKey, reference, kind, fulfillment, deliveryAddress,
      lines: lines.map((line) => ({ ...line, name: stockNames.get(line.stockId) })),
    });
    notifyChange(req.user._id);
    return res.status(201).json({ id: order._id });
  } catch (error) {
    if (error.code === 11000) {
      const existing = await PharmacyOrder.findOne({ pharmacy, requestKey }).select('_id').lean();
      if (existing) return res.status(200).json({ id: existing._id });
    }
    throw error;
  }
}

export async function updatePharmacyOrder(req, res) {
  const pharmacy = req.pharmacy._id;
  const { status } = req.body;
  try {
    const result = await mongoose.connection.transaction(async (session) => {
      const order = await PharmacyOrder.findOne({ _id: req.params.id, pharmacy }).session(session);
      if (!order) return 'missing';
      if (order.status === status) return 'unchanged';
      if (order.status !== PREVIOUS[status]) throw new OrderConflict('This order has already changed. Refresh it before continuing.');

      if (status === 'accepted') {
        for (const line of order.lines) {
          const updated = await PharmacyStock.updateOne({
            _id: line.stockId, pharmacy, quantity: { $gte: line.quantity },
          }, { $inc: { quantity: -line.quantity } }, { session });
          if (!updated.matchedCount) throw new OrderConflict(`Insufficient stock for ${line.name}.`);
        }
      }

      order.status = status;
      await order.save({ session });
      return 'updated';
    });
    if (result === 'missing') return res.status(404).json({ message: 'Order not found.' });
    if (result === 'updated') notifyChange(req.user._id);
    return res.sendStatus(204);
  } catch (error) {
    if (error instanceof OrderConflict) return res.status(409).json({ message: error.message });
    throw error;
  }
}
