import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import express from 'express';
import mongoose from 'mongoose';
import Partner from '../../models/Partner.js';
import User from '../../models/User.js';
import { PharmacyOrder, PharmacyStock } from '../../models/PharmacyOperations.js';
import partnerRoutes from '../../routes/partner.routes.js';
import { initSocket } from '../../sockets/index.js';
import { signAccess } from '../../src/modules/auth/crypto.js';

const uri = process.env.MONGO_REKHA_TEST_URI;
const prefix = '/partner/pharmacy';

test('verified pharmacies manage only their own stock and orders without overselling', { skip: !uri, timeout: 30_000 }, async (t) => {
  assert.match(new URL(uri).pathname, /^\/oeja_rekha_(?:it|test)$/);
  const dbName = `oeja_pharmacy_it_${new mongoose.Types.ObjectId()}`;
  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 5_000 });
  t.after(async () => {
    assert.equal(mongoose.connection.name, dbName);
    try { await mongoose.connection.dropDatabase(); } finally { await mongoose.disconnect(); }
  });
  process.env.JWT_ACCESS_SECRET ||= 'isolated-pharmacy-integration-test-secret';
  await Promise.all([Partner.init(), User.init(), PharmacyOrder.init(), PharmacyStock.init()]);

  const app = express();
  app.use(express.json());
  app.use('/partner', partnerRoutes);
  const server = app.listen(0, '127.0.0.1');
  const io = initSocket(server);
  await once(server, 'listening');
  t.after(() => io.close());
  const url = `http://127.0.0.1:${server.address().port}${prefix}`;
  const request = async (path, token, method = 'GET', body) => {
    const response = await fetch(url + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: response.status, body: response.status === 204 ? null : await response.json() };
  };
  const createPartner = async (index, partnerType, verified = true) => {
    const user = await User.create({
      role: 'Partner', status: 'Approved', firstName: 'Test', lastName: 'Partner',
      email: `pharmacy-${index}@example.test`, phone: `+91900002000${index}`, password: 'TestPassword123!',
    });
    await Partner.create({
      user: user._id, partnerType, clinicName: 'Test Facility', licenseNumber: `TEST-${index}`,
      isVerified: verified, chemistDetails: { homeDeliveryAvailable: false },
    });
    return { token: signAccess(user, true), userId: String(user._id) };
  };
  const first = await createPartner(1, 'Pharmacy');
  const second = await createPartner(2, 'Chemist');
  const clinic = await createPartner(3, 'Clinic');
  const pending = await createPartner(4, 'Pharmacy', false);
  assert.equal((await request('/operations')).status, 401);
  assert.equal((await request('/operations', clinic.token)).status, 403);
  assert.equal((await request('/operations', pending.token)).status, 403);
  assert.deepEqual((await request('/operations', first.token)).body, {
    orders: [], stock: [], homeDeliveryAvailable: false,
  });

  const addStock = (token, name, quantity) =>
    request('/stock', token, 'POST', { name, quantity, reorderLevel: 2 });
  const firstItem = await addStock(first.token, 'Item A', 5);
  const otherItem = await addStock(first.token, 'Item B', 1);
  const secondItem = await addStock(second.token, 'Item A', 2);
  for (const result of [firstItem, otherItem, secondItem]) assert.equal(result.status, 201);
  assert.equal((await addStock(first.token, '  item  a ', 7)).status, 409);
  const itemId = firstItem.body.id;
  const adjust = (token, delta, expectedQuantity) =>
    request(`/stock/${itemId}`, token, 'PATCH', { delta, expectedQuantity });
  assert.equal((await adjust(second.token, 5, 5)).status, 404);
  assert.equal((await adjust(first.token, 1, 5)).status, 204);
  assert.equal((await adjust(first.token, 1, 5)).status, 409);
  assert.equal((await adjust(first.token, -1, 6)).status, 204);

  const record = (token, requestKey, lines, fulfillment = 'pickup') => request('/orders', token, 'POST', {
    requestKey, reference: 'Test order reference', kind: 'otc', fulfillment, lines,
    ...(fulfillment === 'delivery' ? { deliveryAddress: 'Test delivery address' } : {}),
  });
  const lines = [{ stockId: itemId, quantity: 4 }];
  assert.equal((await record(first.token, 'test-order-01', [{ stockId: secondItem.body.id, quantity: 1 }])).status, 400);
  assert.equal((await record(first.token, 'test-delivery-01', lines, 'delivery')).status, 409);
  const a = await record(first.token, 'test-order-01', lines);
  const b = await record(first.token, 'test-order-02', lines);
  assert.equal(a.status, 201);
  assert.equal(b.status, 201);
  assert.deepEqual(await record(first.token, 'test-order-01', lines), { status: 200, body: a.body });
  const status = (token, id, next) => request(`/orders/${id}/status`, token, 'PATCH', { status: next });
  assert.equal((await status(second.token, a.body.id, 'accepted')).status, 404);
  assert.equal((await status(first.token, a.body.id, 'done')).status, 409);
  const attempts = await Promise.all([
    status(first.token, a.body.id, 'accepted'), status(first.token, b.body.id, 'accepted'),
  ]);
  assert.deepEqual(attempts.map((result) => result.status).sort(), [204, 409]);
  const [winner, other] = attempts[0].status === 204 ? [a, b] : [b, a];
  assert.equal((await status(first.token, winner.body.id, 'accepted')).status, 204);
  assert.equal((await status(first.token, other.body.id, 'declined')).status, 204);
  assert.equal((await PharmacyStock.findById(itemId)).quantity, 1);

  const insufficient = await record(first.token, 'test-order-03', [
    { stockId: itemId, quantity: 1 }, { stockId: otherItem.body.id, quantity: 2 },
  ]);
  assert.equal(insufficient.status, 201);
  assert.equal((await status(first.token, insufficient.body.id, 'accepted')).status, 409);
  assert.equal((await PharmacyStock.findById(itemId)).quantity, 1);
  assert.equal((await PharmacyOrder.findById(insufficient.body.id)).status, 'new');

  assert.equal((await status(first.token, winner.body.id, 'progress')).status, 204);
  assert.equal((await status(first.token, winner.body.id, 'done')).status, 204);
  const view = (await request('/operations', first.token)).body;
  assert.equal(view.orders.find((order) => order._id === winner.body.id).status, 'done');
  assert.equal(view.stock.find((item) => item._id === itemId).quantity, 1);
  assert.deepEqual((await request('/operations', second.token)).body.orders, []);
});
