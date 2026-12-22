import test from 'node:test';
import assert from 'node:assert/strict';
import { addReview, getPerformance } from '../controllers/review.controller.js';
import Doctor from '../models/Doctor.js';
import Patient from '../models/Patient.js';
import Appointment from '../models/Appointment.js';
import Payment from '../models/Payment.js';
import AskDocCheckout from '../models/AskDocCheckout.js';
import Review from '../models/Review.js';

const appointmentId = '507f1f77bcf86cd799439011';
const response = () => ({
  code: 200,
  set() { return this; },
  status(code) { this.code = code; return this; },
  json(value) { this.value = value; return this; },
});
const query = rows => ({ select() { return this; }, sort() { return this; }, lean() { return rows; } });

test('only the signed-in patient can rate their completed visit, with an optional comment', async t => {
  const submit = body => addReview({ user: { _id: 'u' }, body: { appointmentId, ...body } }, response());
  t.mock.method(Patient, 'findOne', async ({ user }) => ({ _id: user === 'u' ? 'p' : 'other' }));
  let eligible = false;
  t.mock.method(Appointment, 'findOne', async filter => {
    assert.deepEqual(filter, { patient: 'p', _id: appointmentId, status: 'Completed' });
    return eligible ? { _id: appointmentId, doctor: 'd' } : null;
  });
  t.mock.method(Appointment, 'updateOne', async () => ({}));
  const create = t.mock.method(Review, 'create', async () => ({}));
  t.mock.method(Review, 'aggregate', async () => [{ averageRating: 4, totalReviews: 1 }]);
  const update = t.mock.method(Doctor, 'updateOne', async () => ({}));
  assert.equal((await submit({ rating: 6 })).code, 400);
  assert.equal((await submit({ rating: 3, comment: 'x'.repeat(501) })).code, 400);
  assert.equal((await submit({ rating: 4 })).code, 404);
  eligible = true;
  assert.equal((await submit({ dismiss: true })).code, 200);
  assert.equal(create.mock.callCount(), 0);
  assert.equal((await submit({ doctorId: 'other', rating: 4 })).code, 201);
  assert.deepEqual(create.mock.calls[0].arguments[0], { rating: 4, comment: '', patient: 'p', doctor: 'd', appointment: appointmentId });
  assert.equal(update.mock.calls[0].arguments[1].$set.averageRating, 4);
  assert.ok(Review.schema.indexes().some(([keys, options]) => keys.appointment === 1 && options.unique));
  create.mock.mockImplementation(async () => { throw Object.assign(new Error(), { code: 11000 }); });
  assert.equal((await submit({ rating: 4 })).code, 409);
});

test('doctor report isolates completed visits, counts payments once and omits patient identifiers', async t => {
  t.mock.method(Doctor, 'findOne', async ({ user }) => ({ _id: user === 'u' ? 'd' : 'other' }));
  t.mock.method(Appointment, 'find', filter => {
    assert.deepEqual(filter, { doctor: 'd', status: 'Completed' });
    return query([
      { _id: 'a', mode: 'Offline', consultationFee: 500, patient: 'p' },
      { _id: 'b', mode: 'Online', consultationFee: 600, patient: 'p' },
      { _id: 'c', mode: 'Online', consultationFee: 400, patient: 'q' },
    ]);
  });
  t.mock.method(Payment, 'find', filter => {
    assert.equal(filter.status, 'Completed');
    assert.deepEqual(filter.appointment.$in, ['a', 'b', 'c']);
    return query([{ appointment: 'a', amount: 500 }, { appointment: 'a', amount: 500 }]);
  });
  t.mock.method(AskDocCheckout, 'find', filter => {
    assert.equal(filter.doctor, 'd');
    assert.equal(filter.status, 'confirmed');
    return query([{ _id: 'b', amount: 60000 }]);
  });
  t.mock.method(Review, 'find', filter => {
    assert.deepEqual(filter, { doctor: 'd' });
    return query([{ _id: 'r', patient: 'p', rating: 5, comment: 'Useful' }]);
  });
  const res = await getPerformance({ user: { _id: 'u' } }, response());
  assert.equal(res.code, 200);
  assert.deepEqual(res.value, {
    online: 2, clinic: 1, patients: 2, fees: 1500, missingFees: 0, collected: 1100, paidVisits: 2,
    reviews: [{ id: 'r', rating: 5, comment: 'Useful', createdAt: undefined }],
  });
});
