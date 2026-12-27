import test from 'node:test';
import assert from 'node:assert/strict';
import ScanCase from '../models/ScanCase.js';
import RekhaBooking from '../models/RekhaBooking.js';
import RekhaChatMessage from '../models/RekhaChatMessage.js';
import Notification from '../models/Notification.js';
import { createCase, getCaseById, getMyCases } from '../controllers/scan.controller.js';
import { getBookingChatAttachment, listBookingChatMessages } from '../services/rekhaChat.service.js';

const id = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const family = { _id: 'booker', role: 'Patient' };
const owner = { _id: 'patient', role: 'Patient' };
const response = () => ({ code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } });

test('legacy Scan bookers cannot read another patient case or use family grants to create one', async t => {
  t.mock.method(ScanCase, 'findById', () => ({
    populate: async () => ({ _id: id, patient: owner._id, bookedBy: family._id }),
  }));
  t.mock.method(ScanCase, 'find', query => {
    assert.deepEqual(query, { patient: family._id });
    return { sort: () => ({ populate: async () => [] }) };
  });
  const caseResponse = response();
  await getCaseById({ user: family, params: { id } }, caseResponse);
  assert.equal(caseResponse.code, 403);
  const listResponse = response();
  await getMyCases({ user: family }, listResponse);
  assert.deepEqual(listResponse.body.cases, []);
  const intakeResponse = response();
  await createCase({ user: family, body: { familyAccessId: id } }, intakeResponse);
  assert.equal(intakeResponse.code, 403);
});

test('a Rekha family booker can open the conversation without clinical messages or attachments', async t => {
  const booking = {
    _id: id, patient: { user: owner._id }, bookedBy: family._id,
    status: 'confirmed', visitStatus: 'met_patient', helper: { user: 'helper' },
    visitStartedAt: new Date(), meetingCodeVerifiedAt: new Date(),
  };
  const query = () => ({
    session() { return this; }, select() { return this; }, populate() { return this; }, lean: async () => booking,
  });
  t.mock.method(RekhaBooking, 'findById', query);
  t.mock.method(RekhaChatMessage, 'find', filter => {
    assert.deepEqual(filter.messageType, { $nin: ['report', 'slip'] });
    return { sort: () => ({ limit: () => ({ lean: async () => [{ _id: id, messageType: 'text', text: 'I have arrived.' }] }) }) };
  });
  t.mock.method(RekhaChatMessage, 'countDocuments', async () => 0);
  t.mock.method(Notification, 'countDocuments', async () => 0);
  t.mock.method(Notification, 'find', () => ({ select: () => ({ lean: async () => [] }) }));
  const chat = await listBookingChatMessages({ bookingId: id, user: family });
  assert.equal(chat.mode, 'active');
  assert.equal(chat.messages[0].text, 'I have arrived.');
  t.mock.method(RekhaChatMessage, 'findOne', () => ({
    lean: async () => ({ messageType: 'report', attachmentKey: 'private-file' }),
  }));
  await assert.rejects(
    getBookingChatAttachment({ bookingId: id, messageId: id, part: 'attachment', user: family }),
    { status: 404 },
  );
});
