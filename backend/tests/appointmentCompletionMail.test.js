import test from 'node:test';
import assert from 'node:assert/strict';
import Appointment from '../models/Appointment.js';
import AskDocCheckout from '../models/AskDocCheckout.js';
import Payment from '../models/Payment.js';
import transporter from '../config/emailConfig.js';
import { deliverNextConfirmation } from '../services/appointmentConfirmation.service.js';
import { completionMail } from '../services/appointmentCompletionMail.service.js';

const consultation = {
  _id: 'a0123456789b0123456789cd',
  date: new Date('2030-01-05T05:00:00Z'),
  timeSlot: '10:30',
  mode: 'Online',
  status: 'Completed',
  patient: { _id: 'test-patient', user: { email: 'patient@example.test', firstName: 'Test' } },
  doctor: { user: { firstName: 'Anand', lastName: 'Rao' } },
};

const row = value => ({ sort() { return this; }, select() { return this; }, lean: async () => value });

test('confirmed AskDoc attaches a PDF and invites the patient to rate', async t => {
  t.mock.method(AskDocCheckout, 'findOne', filter => {
    assert.equal(filter._id, consultation._id);
    assert.equal(filter.patient, consultation.patient._id);
    assert.equal(filter.status, 'confirmed');
    return row({ amount: 19900, paymentId: 'pay_test' });
  });
  const mail = await completionMail({ ...consultation, testName: 'AskDoc consultation' });
  assert.equal(mail.to.address, 'patient@example.test');
  assert.match(mail.text, /Dr\. Anand Rao is complete/);
  assert.match(mail.text, /rate your doctor/);
  assert.equal(mail.attachments[0].content.subarray(0, 5).toString(), '%PDF-');
  assert.equal(mail.attachments[0].contentType, 'application/pdf');
});

test('scheduled receipt matches a completed payment by appointment and owner', async t => {
  const lookup = t.mock.method(Payment, 'findOne', filter => {
    assert.equal(filter.appointment, consultation._id);
    assert.equal(filter.patient, consultation.patient._id);
    assert.equal(filter.status, 'Completed');
    return row({ amount: 199, razorpayPaymentId: 'pay_scheduled' });
  });
  const mail = await completionMail(consultation);
  assert.equal(lookup.mock.callCount(), 1);
  assert.match(mail.subject, /Online consultation completed/);
  assert.match(mail.attachments[0].filename, /\.pdf$/);
});

test('guest completion only emails a verified address and leaves out the patient rating instruction', async () => {
  const appointment = {
    ...consultation, patient: null, testName: 'AskDoc consultation',
    demoPayment: { method: 'upi', amount: 199, reference: 'TEST-DEMO' },
    guestUser: { _id: 'guest', name: 'Guest', email: 'guest@example.test', isVerified: false },
  };
  assert.equal(await completionMail(appointment), null);
  appointment.guestUser.isVerified = true;
  const mail = await completionMail(appointment);
  assert.equal(mail.to.address, 'guest@example.test');
  assert.doesNotMatch(mail.text, /rate your doctor/);
  assert.equal(mail.attachments.length, 1);
});

test('completion queue sends one receipt and acknowledges delivery', async t => {
  let sent = false;
  t.mock.method(Appointment, 'findOneAndUpdate', filter => ({
    select() {
      assert.equal(filter.status, 'Completed');
      assert.equal(filter.mode, 'Online');
      assert.equal(filter.completionSentAt, null);
      assert.ok(filter.completionDueAt.$lte instanceof Date);
      return sent ? null : { ...consultation, completionAttempts: 1 };
    },
  }));
  t.mock.method(Appointment, 'findOne', () => ({
    populate(path) {
      if (path === 'guestUser') return { ...consultation, demoPayment: { method: 'free' } };
      return this;
    },
  }));
  t.mock.method(Appointment, 'updateOne', async (filter, update) => {
    assert.equal(filter._id, consultation._id);
    assert.ok(filter.completionDueAt instanceof Date);
    assert.ok(update.$set.completionSentAt instanceof Date);
    sent = true;
  });
  const send = t.mock.method(transporter, 'sendMail', async mail => {
    assert.equal(mail.to.address, 'patient@example.test');
    assert.ok(mail.attachments[0].content.length > 0);
  });
  assert.equal(await deliverNextConfirmation(new Date(), 'completed'), true);
  assert.equal(await deliverNextConfirmation(new Date(), 'completed'), false);
  assert.equal(send.mock.callCount(), 1);
});
