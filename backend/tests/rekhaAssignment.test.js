import test from 'node:test';
import assert from 'node:assert/strict';
import RekhaBooking from '../models/RekhaBooking.js';
import RekhaAssignmentOffer from '../models/RekhaAssignmentOffer.js';
import RekhaOperationsAlert from '../models/RekhaOperationsAlert.js';
import { listAvailableRekhaAssignments } from '../controllers/rekhaAssignment.controller.js';
import { listAdminRekhaBookings } from '../controllers/adminRekhaBooking.controller.js';

const futureDate = () => new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString().slice(0, 10);
const response = () => {
  const result = { statusCode: 200, body: null };
  result.status = (code) => { result.statusCode = code; return result; };
  result.json = (body) => { result.body = body; return result; };
  return result;
};

test('Helper jobs expose only that Helper’s current active offer without patient data', async (t) => {
  const originalSecret = process.env.REKHA_MEETING_CODE_SECRET;
  process.env.REKHA_MEETING_CODE_SECRET = 'assignment-list-test-secret-with-at-least-32-bytes';
  const originalOfferFind = RekhaAssignmentOffer.find;
  const originalAlertFind = RekhaOperationsAlert.find;
  let filter;
  const record = { _id: 'booking-id', status: 'confirmed', capacityReservationState: 'held', assignmentState: 'offered', patient: 'private-patient-id', notes: 'private note', meetingCode: '1234', date: futureDate(), slotStart: '09:00', durationCode: 'half_day', durationMinutes: 120, department: 'General Medicine', hospital: { name: 'Demo Hospital', address: { city: 'Pune' } } };
  RekhaAssignmentOffer.find = (where) => {
    filter = where;
    const query = { populate() { return this; }, sort() { return this; }, limit() { return this; }, async lean() { return [{ _id: 'offer-id', sequence: 1, offeredAt: new Date(), expiresAt: new Date(Date.now() + 180000), booking: record }]; } };
    return query;
  };
  t.after(() => { RekhaAssignmentOffer.find = originalOfferFind; RekhaOperationsAlert.find = originalAlertFind; if (originalSecret === undefined) delete process.env.REKHA_MEETING_CODE_SECRET; else process.env.REKHA_MEETING_CODE_SECRET = originalSecret; });
  const res = response();
  await listAvailableRekhaAssignments({ helper: { _id: 'approved-helper-id' }, log: { error() {} } }, res);
  assert.equal(filter.helper, 'approved-helper-id');
  assert.equal(filter.state, 'offered');
  assert.equal(res.body.assignments.length, 1);
  assert.equal('patient' in res.body.assignments[0], false);
  assert.equal('notes' in res.body.assignments[0], false);
  assert.equal('meetingCode' in res.body.assignments[0], false);
  assert.equal(res.body.assignments[0].sequence, 1);
});

test('Admin booking listing uses a bounded projection without meeting codes or payment provider references', async (t) => {
  const originalFind = RekhaBooking.find;
  const originalOfferFind = RekhaAssignmentOffer.find;
  const originalAlertFind = RekhaOperationsAlert.find;
  let projection;
  RekhaBooking.find = () => ({
    select(value) { projection = value; return this; },
    populate() { return this; }, sort() { return this; }, limit() { return this; },
    async lean() { return [{ _id: 'booking-id', status: 'pending_payment', priceSnapshot: { totalAmountPaise: 14900 } }]; },
  });
  RekhaAssignmentOffer.find = () => ({ select() { return this; }, populate() { return this; }, sort() { return this; }, async lean() { return []; } });
  RekhaOperationsAlert.find = () => ({ sort() { return this; }, async lean() { return []; } });
  t.after(() => { RekhaBooking.find = originalFind; RekhaAssignmentOffer.find = originalOfferFind; RekhaOperationsAlert.find = originalAlertFind; });
  const res = response();
  await listAdminRekhaBookings({ log: { error() {} } }, res);
  assert.equal(projection.includes('meetingCode'), false);
  assert.equal(projection.includes('paymentOrderReference'), false);
  assert.equal(res.body.bookings.length, 1);
});
