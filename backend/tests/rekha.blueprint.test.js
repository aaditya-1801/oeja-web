import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateFinalTripBill,
  calculateHourlyQuote,
  getGraceMinutesForHours,
  isNightLocalHour,
  splitDayNightMinutes,
} from '../services/rekhaPricing.service.js';
import { parseUpiUri } from '../services/rekhaChat.service.js';
import { toPublicWorkerCard } from '../controllers/helper.controller.js';
import { createRekhaBooking } from '../controllers/rekhaBooking.controller.js';
import { activateTripCover, deactivateTripCover } from '../services/rekhaInsurance.service.js';
import { createRekhaBookingSchema } from '../validations/rekhaBooking.validation.js';
import { calculatePolicyRefundAmountPaise } from '../services/rekhaRefund.service.js';
import RekhaBooking from '../models/RekhaBooking.js';
import PricingConfig from '../models/PricingConfig.js';
import PricingConfigState from '../models/PricingConfigState.js';
import Hospital from '../models/Hospital.js';
import Patient from '../models/Patient.js';
import PatientFamilyAccess from '../models/PatientFamilyAccess.js';
import mongoose from 'mongoose';

// ── Blueprint Slide 5: Pricing, Grace Minutes & Worked Examples ─────────────

test('Blueprint Slide 5 Worked Example 1: 2h day booking ending at 2h 12m -> 2.5 x ₹100 = ₹250', () => {
  // 10:00 AM IST = 04:30 UTC
  const startedAt = new Date('2026-12-01T04:30:00.000Z');
  const endedAt = new Date(startedAt.getTime() + (2 * 60 + 12) * 60_000);
  const bill = calculateFinalTripBill({
    bookedHours: 2,
    startedAt,
    endedAt,
    offsetMinutes: 330,
    includeTripProtectionFee: false,
  });
  assert.equal(bill.graceMinutesApplied, 0);
  assert.equal(bill.extraHalfHourBlocks, 1);
  assert.equal(bill.billableMinutes, 150);
  assert.equal(bill.serviceFeePaise, 25000); // ₹250
});

test('Blueprint Slide 5 Worked Example 2: 4h day booking ending at 4h 25m -> 4.5 x ₹80 = ₹360', () => {
  const startedAt = new Date('2026-12-01T04:30:00.000Z');
  const endedAt = new Date(startedAt.getTime() + (4 * 60 + 25) * 60_000);
  const bill = calculateFinalTripBill({
    bookedHours: 4,
    startedAt,
    endedAt,
    offsetMinutes: 330,
    includeTripProtectionFee: false,
  });
  assert.equal(bill.graceMinutesApplied, 10);
  assert.equal(bill.extraHalfHourBlocks, 1); // 15 min over grace -> 1 half-hour block
  assert.equal(bill.billableMinutes, 270);
  assert.equal(bill.serviceFeePaise, 36000); // ₹360
});

test('Blueprint Slide 5 Worked Example 3: 7h day booking ending at 7h 18m -> 7 x ₹80 = ₹560 (no extra)', () => {
  const startedAt = new Date('2026-12-01T04:30:00.000Z');
  const endedAt = new Date(startedAt.getTime() + (7 * 60 + 18) * 60_000);
  const bill = calculateFinalTripBill({
    bookedHours: 7,
    startedAt,
    endedAt,
    offsetMinutes: 330,
    includeTripProtectionFee: false,
  });
  assert.equal(bill.graceMinutesApplied, 20);
  assert.equal(bill.extraHalfHourBlocks, 0); // 18m <= 20m grace
  assert.equal(bill.billableMinutes, 420);
  assert.equal(bill.serviceFeePaise, 56000); // ₹560
});

test('Blueprint Slide 5 Worked Example 4: 5h day booking prepays 3 x ₹80 = ₹240 upfront', () => {
  const startAt = new Date('2026-12-01T04:30:00.000Z'); // 10:00 AM IST
  const quote = calculateHourlyQuote({
    startAt,
    expectedHours: 5,
    offsetMinutes: 330,
  });
  assert.equal(quote.tier, 'over_3_hours');
  assert.equal(quote.upfrontHours, 3);
  assert.equal(quote.upfrontServiceFeePaise, 24000); // ₹240 upfront service fee
  assert.equal(quote.estimatedServiceFeePaise, 40000); // ₹400 full 5h service fee
  assert.equal(quote.tripProtectionFeePaise, 1500); // ₹15 transparent insurance fee
  assert.equal(quote.upfrontTotalPaise, 25500);
});

test('Blueprint Slide 5 Day/Night split: night starts at 8:00 PM (₹125/hr <=3h, ₹100/hr >3h)', () => {
  assert.equal(isNightLocalHour(19, 20, 6), false);
  assert.equal(isNightLocalHour(20, 20, 6), true);
  assert.equal(isNightLocalHour(2, 20, 6), true);
  assert.equal(isNightLocalHour(6, 20, 6), false);

  // 7:00 PM IST (13:30 UTC) for 2 hours -> 1h day (₹100) + 1h night (₹125) = ₹225
  const startAt = new Date('2026-12-01T13:30:00.000Z');
  const split = splitDayNightMinutes({ startAt, durationMinutes: 120, offsetMinutes: 330 });
  assert.deepEqual(split, { dayMinutes: 60, nightMinutes: 60 });

  const quote = calculateHourlyQuote({ startAt, expectedHours: 2, offsetMinutes: 330 });
  assert.equal(quote.estimatedServiceFeePaise, 22500); // ₹100 + ₹125
  assert.equal(getGraceMinutesForHours(2), 0);
  assert.equal(getGraceMinutesForHours(5), 10);
  assert.equal(getGraceMinutesForHours(8), 20);
});

test('Blueprint Slide 8: Trip Protection Fee is never deducted from worker earnings', () => {
  const startedAt = new Date('2026-12-01T04:30:00.000Z');
  const endedAt = new Date(startedAt.getTime() + 3 * 60 * 60_000);
  const bill = calculateFinalTripBill({
    bookedHours: 3,
    startedAt,
    endedAt,
    offsetMinutes: 330,
    upfrontPaidPaise: 31500, // ₹300 + ₹15 protection fee
    includeTripProtectionFee: true,
  });
  assert.equal(bill.serviceFeePaise, 30000);
  assert.equal(bill.tripProtectionFeePaise, 1500);
  assert.equal(bill.totalAmountPaise, 31500);
  assert.equal(bill.balanceDuePaise, 0);
  assert.equal(bill.workerGrossPaise, 30000);
  assert.equal(bill.platformFeePaise, 4500); // 15% of ₹300 = ₹45 (Slide 11)
  assert.equal(bill.workerNetPaise, 25500);  // ₹255 to worker; ₹15 insurance untouched
});

// ── Blueprint Slide 7: UPI QR Payee Name Extraction ─────────────────────────

test('Blueprint Slide 7: UPI QR parser extracts payee name, VPA, and amount in paise', () => {
  const parsed = parseUpiUri('upi://pay?pa=apollolab@hdfcbank&pn=Apollo%20Diagnostics%20Delhi&am=850.50&tn=CBC%20Blood%20Test');
  assert.equal(parsed.payeeName, 'Apollo Diagnostics Delhi');
  assert.equal(parsed.payeeVpa, 'apollolab@hdfcbank');
  assert.equal(parsed.amountPaise, 85050);
  assert.equal(parsed.purpose, 'CBC Blood Test');
});

// ── Blueprint Slide 7 & 9: Worker Privacy Invariant ─────────────────────────

test('Blueprint Slide 7 & 9: Public worker card exposes locality only, never privateAddress or phone', () => {
  const card = toPublicWorkerCard({
    _id: '507f1f77bcf86cd799439011',
    user: { firstName: 'Meera', lastName: 'Sharma', phone: '9876543210', email: 'meera@example.com' },
    gender: 'Female',
    locality: 'Lajpat Nagar',
    city: 'Delhi',
    privateAddress: 'House 42B, Secret Street, Lajpat Nagar',
    languages: ['Hindi', 'English'],
    skills: ['Elderly care', 'Wheelchair help', 'OPD queues'],
    verificationStatus: 'Approved',
    ratingAvg: 4.8,
    completedTripsCount: 128,
    isOejaHero: true,
    heroReason: 'Assisted cardiac emergency with 108',
  });
  assert.equal(card.name, 'Meera Sharma');
  assert.equal(card.locality, 'Lajpat Nagar');
  assert.equal(card.policeVerified, true);
  assert.equal(card.isOejaHero, true);
  assert.equal('privateAddress' in card, false);
  assert.equal('phone' in card, false);
  assert.equal('email' in card, false);
});

// ── Blueprint Slide 8: Insurance COVER ON / COVER OFF ───────────────────────

test('Blueprint Slide 8: Trip insurance switches COVER ON at Met patient and COVER OFF at Service ended', async () => {
  const booking = { _id: '507f1f77bcf86cd799439012', priceSnapshot: { tripProtectionFeePaise: 1500 } };
  const on = await activateTripCover({ booking, helperId: '507f1f77bcf86cd799439011' });
  assert.equal(on.coverStatus, 'active');
  assert.match(on.policyReference, /^OEJA-REKHA-COV-/);
  assert.equal(on.tripProtectionFeePaise, 1500);

  const off = await deactivateTripCover({ booking: { ...booking, insurance: on } });
  assert.equal(off.coverStatus, 'closed');
  assert.equal(off.policyReference, on.policyReference);
  assert.ok(off.coverOffAt instanceof Date);
});

// ── Blueprint Slide 2, 6, 11: Booking Validation & Refund Policy v2 ─────────

test('Blueprint hourly booking validation supports serviceType, bookingMode, expectedHours, and selectedHelperId', () => {
  const { error, value } = createRekhaBookingSchema.validate({
    patientId: '507f1f77bcf86cd799439011',
    hospitalId: '507f1f77bcf86cd799439012',
    date: '2026-12-05',
    slotStart: '09:30',
    duration: 'hourly',
    expectedHours: 5,
    serviceType: 'hospital_visit',
    bookingMode: 'scheduled',
    selectedHelperId: '507f1f77bcf86cd799439013',
    pickupAddress: { text: '14 Green Park', locality: 'Green Park' },
    dropAddress: { text: '14 Green Park', locality: 'Green Park' },
    preferredTravelMode: 'cab',
  });
  assert.equal(error, undefined);
  assert.equal(value.expectedHours, 5);
  assert.equal(value.serviceType, 'hospital_visit');
});

test('manual hospital details are saved with the hourly booking and included in its idempotency check', async (t) => {
  const patientId = new mongoose.Types.ObjectId();
  const userId = new mongoose.Types.ObjectId();
  const manualHospital = { name: 'City Hospital', address: { line1: '42 Main Road', city: 'Pune', state: 'Maharashtra', pinCode: '411001' } };
  const hospitalLookup = t.mock.method(Hospital, 'findOne', () => { throw new Error('Unexpected hospital lookup'); });
  const patient = { _id: patientId };
  t.mock.method(Patient, 'findOne', () => ({ select: () => ({ lean: async () => patient }), populate: () => ({ lean: async () => patient }) }));
  t.mock.method(PatientFamilyAccess, 'find', () => ({ select: () => ({ lean: async () => [] }) }));
  t.mock.method(PricingConfigState, 'findById', () => ({ lean: async () => null }));
  let saved;
  t.mock.method(RekhaBooking, 'findOne', () => ({ select: async () => saved }));
  const insert = t.mock.method(RekhaBooking.collection, 'insertOne', async (document) => {
    saved = RekhaBooking.hydrate(document);
    return { insertedId: document._id };
  });
  const submit = async (details) => {
    const { error, value } = createRekhaBookingSchema.validate({
      patientId: patientId.toString(), date: '2030-12-05', slotStart: '09:30', duration: 'hourly', expectedHours: 3, manualHospital: details,
    });
    assert.equal(error, undefined);
    const res = { status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; } };
    await createRekhaBooking({ user: { _id: userId }, body: value, idempotencyKey: 'manual-hospital-test' }, res);
    return res;
  };

  const first = await submit(manualHospital);
  assert.equal(first.statusCode, 201);
  assert.equal(saved.hospital, null);
  assert.deepEqual(saved.manualHospital.toObject(), manualHospital);
  assert.deepEqual(first.body.booking.hospital, manualHospital);
  assert.equal(first.body.booking.priceSnapshot.pricingModel, 'hourly_v2');
  assert.equal((await submit(manualHospital)).statusCode, 200);
  assert.equal((await submit({ ...manualHospital, name: 'Different Hospital' })).statusCode, 409);
  assert.equal(insert.mock.callCount(), 1);
  assert.equal(hospitalLookup.mock.callCount(), 0);
});

test('Blueprint Slide 6 & 11: Refund policy supports cancellation_before_lock (100%) and fake_qr_refund_first (100%)', () => {
  const booking = {
    _id: { toString: () => '507f1f77bcf86cd799439012' },
    priceSnapshot: { pricingConfigVersion: 1, refundPolicyVersion: 1 },
  };
  const pricingConfig = {
    version: 1,
    refundPolicy: {
      version: 1,
      cancellationAtLeastSixHoursPercent: 100,
      cancellationInsideSixHoursPercent: 50,
      helperNoShowPercent: 100,
      paidUnfulfilledPercent: 100,
      scheduledBeforeLockPercent: 100,
      scheduledAfterLockPenaltyPercent: 50,
      fakeQrRefundFirstPercent: 100,
    },
  };
  const beforeLock = calculatePolicyRefundAmountPaise({
    capturedAmountPaise: 24000,
    booking,
    operation: { booking: '507f1f77bcf86cd799439012', policyVersion: 1, reason: 'cancellation_before_lock', amountPaise: 24000 },
    pricingConfig,
  });
  assert.equal(beforeLock.percentage, 100);
  assert.equal(beforeLock.amountPaise, 24000);

  const fakeQr = calculatePolicyRefundAmountPaise({
    capturedAmountPaise: 24000,
    booking,
    operation: {
      booking: '507f1f77bcf86cd799439012',
      policyVersion: 1,
      reason: 'fake_qr_refund_first',
      amountPaise: 24000,
      determinationAuditEventId: '507f1f77bcf86cd799439099',
    },
    pricingConfig,
  });
  assert.equal(fakeQr.percentage, 100);
  assert.equal(fakeQr.amountPaise, 24000);
});

test('Regression: RekhaBooking validates legacy package priceSnapshot cleanly with exact deepEqual shape', async () => {
  const doc = new RekhaBooking({
    patient: new mongoose.Types.ObjectId(),
    bookedBy: new mongoose.Types.ObjectId(),
    hospital: new mongoose.Types.ObjectId(),
    department: 'Cardiology',
    date: '2026-12-05',
    slotStart: '09:00',
    slotOffsetMinutes: 330,
    durationCode: 'half_day',
    durationMinutes: 30,
    priceSnapshot: {
      pricingConfigVersion: 2,
      components: [{ code: 'REKHA_HALF', amountPaise: 15001 }],
      totalAmountPaise: 15001,
      currency: 'INR',
      refundPolicyVersion: 1,
    },
  });
  await doc.validate();
  assert.deepEqual(doc.toObject().priceSnapshot, {
    pricingConfigVersion: 2,
    components: [{ code: 'REKHA_HALF', amountPaise: 15001 }],
    totalAmountPaise: 15001,
    currency: 'INR',
    refundPolicyVersion: 1,
  });

  const cfg = new PricingConfig({
    version: 1,
    pricesPaise: { REKHA_HALF: 14900, REKHA_FULL: 24900, REKHA_EXTRA_30: 4000 },
    currency: 'INR',
    refundPolicy: {
      version: 1,
      cancellationAtLeastSixHoursPercent: 100,
      cancellationInsideSixHoursPercent: 50,
      helperNoShowPercent: 100,
      paidUnfulfilledPercent: 100,
    },
    requestId: 'schema-regression-check',
  });
  await cfg.validate();
});
