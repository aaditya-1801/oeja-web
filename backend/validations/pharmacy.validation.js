import Joi from 'joi';

const name = Joi.string().trim().min(1).max(120);
const quantity = Joi.number().integer().min(0).max(99999);
const id = Joi.string().hex().length(24).lowercase();

export const addPharmacyStockSchema = Joi.object({
  name: name.required(),
  quantity: quantity.required(),
  reorderLevel: quantity.required(),
}).required();

export const updatePharmacyStockSchema = Joi.object({
  delta: Joi.number().integer().min(-99999).max(99999).invalid(0),
  expectedQuantity: Joi.when('delta', { is: Joi.exist(), then: quantity.required(), otherwise: Joi.forbidden() }),
  reorderLevel: quantity,
}).xor('delta', 'reorderLevel').required();

export const createPharmacyOrderSchema = Joi.object({
  requestKey: Joi.string().pattern(/^[\w-]{12,80}$/).required(),
  reference: name.required(),
  kind: Joi.string().valid('prescription', 'otc').required(),
  fulfillment: Joi.string().valid('pickup', 'delivery').required(),
  deliveryAddress: Joi.when('fulfillment', {
    is: 'delivery', then: Joi.string().trim().min(1).max(300).required(), otherwise: Joi.forbidden(),
  }),
  lines: Joi.array().items(Joi.object({
    stockId: id.required(),
    quantity: quantity.min(1).required(),
  })).unique('stockId').min(1).max(30).required(),
}).required();

export const updatePharmacyOrderSchema = Joi.object({
  status: Joi.string().valid('accepted', 'progress', 'done', 'declined').required(),
}).required();
