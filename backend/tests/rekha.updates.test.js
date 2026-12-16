import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import Helper, { computeHelperAge, formatHelperCode } from '../models/Helper.js';
import RekhaBooking from '../models/RekhaBooking.js';
import RekhaChatMessage from '../models/RekhaChatMessage.js';
import Notification from '../models/Notification.js';
import VisitStep from '../models/VisitStep.js';
import {
  decryptCallRecordingBuffer,
  encryptCallRecordingBuffer,
} from '../services/rekhaCallRecording.service.js';
import {
  doesHelperMatchPreferences,
  evaluateHelperMatch,
  toPublicWorkerCard,
} from '../controllers/helper.controller.js';
import { helperRegistrationSchema } from '../validations/helper.validation.js';
import { createRekhaBookingSchema } from '../validations/rekhaBooking.validation.js';
import { REKHA_CLOSURE_AUTO_CONFIRM_MS } from '../constants/rekha.js';

test('call recording envelope AES-256-GCM encrypts, decrypts, and detects tampering', () => {
  process.env.REKHA_CALL_RECORDING_SECRET = 'test-rekha-call-recording-master-secret-key-64-bytes-long-value!';
  const sampleAudio = Buffer.from('WEBM-OPUS-VOICE-CALL-RECORDING-SAMPLE-BYTES-1234567890');

  const first = encryptCallRecordingBuffer(sampleAudio);
  const second = encryptCallRecordingBuffer(sampleAudio);

  assert.equal(first.encryption.algorithm, 'aes-256-gcm');
  assert.equal(first.encryption.keyVersion, 'v1');
  assert.notEqual(first.encryptedBuffer.toString('hex'), sampleAudio.toString('hex'));
  // Fresh DEK and IV every time
  assert.notEqual(first.encryption.wrappedDek, second.encryption.wrappedDek);
  assert.notEqual(first.encryption.iv, second.encryption.iv);
  assert.equal(first.encryption.sha256, second.encryption.sha256);

  const decrypted = decryptCallRecordingBuffer({
    encryptedBuffer: first.encryptedBuffer,
    encryption: first.encryption,
  });
  assert.deepEqual(decrypted, sampleAudio);

  // Tampering with encrypted payload must fail authentication
  const tampered = Buffer.from(first.encryptedBuffer);
  tampered[0] ^= 0xff;
  assert.throws(() => decryptCallRecordingBuffer({
    encryptedBuffer: tampered,
    encryption: first.encryption,
  }));
});

test('toPublicWorkerCard exposes Photo + OEJA-RKH ID + KYC/Police badges and never leaks private PII', () => {
  const helperId = new mongoose.Types.ObjectId('67f1234567890abcdef12345');
  const card = toPublicWorkerCard({
    _id: helperId,
    user: { firstName: 'Asha', lastName: 'Devi', phone: '9876543210', email: 'asha@example.com' },
    photoUrl: 'https://cdn.example.com/helpers/asha.jpg',
    gender: 'Female',
    dateOfBirth: new Date('1995-05-10T00:00:00Z'),
    locality: 'Lajpat Nagar',
    city: 'Delhi',
    privateAddress: 'House 42 Secret Lane',
    verificationStatus: 'Approved',
    documents: [{ documentType: 'Kyc', objectKey: 'private/aadhaar-1234.pdf' }],
    trainingCompleted: true,
    isOnline: true,
  });

  assert.equal(card.helperCode, 'OEJA-RKH-12345');
  assert.equal(card.photoUrl, 'https://cdn.example.com/helpers/asha.jpg');
  assert.equal(card.kycVerified, true);
  assert.equal(card.policeVerified, true);
  assert.ok(card.age >= 29);
  assert.equal(card.privateAddress, undefined);
  assert.equal(card.phone, undefined);
  assert.equal(card.email, undefined);
  assert.equal(card.documents, undefined);
  assert.equal(formatHelperCode({ helperCode: 'OEJA-RKH-99999' }), 'OEJA-RKH-99999');
  assert.equal(computeHelperAge(new Date('2000-01-01T00:00:00Z'), new Date('2026-06-01T00:00:00Z')), 26);
});

test('Age, Gender, and Location filter matching evaluates exact matches and fallback mismatch reasons', () => {
  const helper = {
    gender: 'Female',
    dateOfBirth: new Date('1996-01-01T00:00:00Z'), // ~30 yrs
    locality: 'Lajpat Nagar',
    city: 'New Delhi',
    serviceArea: { localities: ['South Extension', 'AIIMS'] },
  };

  const exact = evaluateHelperMatch(helper, {
    gender: 'Female',
    ageMin: 26,
    ageMax: 35,
    location: 'Lajpat Nagar',
  });
  assert.equal(exact.exactMatch, true);
  assert.equal(exact.mismatchReasons.length, 0);
  assert.equal(doesHelperMatchPreferences(helper, { gender: 'Female', ageMin: 26, ageMax: 35, locality: 'AIIMS' }), true);

  const partial = evaluateHelperMatch(helper, {
    gender: 'Male',
    ageMin: 36,
    ageMax: 50,
    location: 'Dwarka',
  });
  assert.equal(partial.exactMatch, false);
  assert.equal(partial.mismatchReasons.length, 3);
  assert.equal(doesHelperMatchPreferences(helper, { gender: 'Male', usedFallback: false }), false);
  assert.equal(doesHelperMatchPreferences(helper, { gender: 'Male', usedFallback: true }), true);
});

test('helper registration enforces adult age (18+) and booking validation accepts helperPreferences', () => {
  const underage = helperRegistrationSchema.validate({
    firstName: 'Young',
    lastName: 'User',
    email: 'young@example.com',
    password: 'Password123!',
    phone: '9876543210',
    dateOfBirth: new Date(Date.now() - 16 * 365.25 * 86_400_000).toISOString().slice(0, 10),
  });
  assert.ok(underage.error);

  const adult = helperRegistrationSchema.validate({
    firstName: 'Adult',
    lastName: 'Helper',
    email: 'adult@example.com',
    password: 'Password123!',
    phone: '9876543210',
    dateOfBirth: '1994-03-15',
  });
  assert.equal(adult.error, undefined);

  const bookingPayload = createRekhaBookingSchema.validate({
    patientId: new mongoose.Types.ObjectId().toHexString(),
    hospitalName: 'AIIMS New Delhi',
    date: '2026-12-20',
    slotStart: '10:00',
    duration: 'hourly',
    expectedHours: 3,
    selectedHelperId: new mongoose.Types.ObjectId().toHexString(),
    helperPreferences: {
      ageMin: 26,
      ageMax: 35,
      gender: 'Female',
      locality: 'Lajpat Nagar',
      city: 'Delhi',
      usedFallback: false,
    },
  });
  assert.equal(bookingPayload.error, undefined);
});

test('schemas support two-step closure (24h auto-confirm), call recordings, helper identity cards, and Rekha notifications', () => {
  assert.equal(REKHA_CLOSURE_AUTO_CONFIRM_MS, 24 * 60 * 60 * 1000);

  const bookingDoc = new RekhaBooking({
    patient: new mongoose.Types.ObjectId(),
    bookedBy: new mongoose.Types.ObjectId(),
    hospitalName: 'AIIMS New Delhi',
    date: '2026-12-20',
    slotStart: '10:00',
    durationCode: 'hourly',
    durationMinutes: 120,
    expectedHours: 2,
    visitStatus: 'pending_closure_confirmation',
    helperPreferences: { ageMin: 26, ageMax: 35, gender: 'Female', locality: 'Saket' },
    jobClosure: {
      requestedAt: new Date(),
      autoCloseAt: new Date(Date.now() + REKHA_CLOSURE_AUTO_CONFIRM_MS),
    },
  });
  assert.equal(bookingDoc.validateSync(), undefined);

  const callMsg = new RekhaChatMessage({
    booking: bookingDoc._id,
    senderUser: new mongoose.Types.ObjectId(),
    senderRole: 'Patient',
    senderName: 'Test Booker',
    messageType: 'call_recording',
    text: 'Internet Voice Call (02:15) — AES-256-GCM Encrypted & Saved for Audit',
    callRecording: {
      callId: 'call-123',
      callerUser: new mongoose.Types.ObjectId(),
      callerRole: 'Patient',
      status: 'completed',
      startedAt: new Date(),
      durationSeconds: 135,
      recordingObjectKey: 'patients/p1/rekha/b1/calls/call-123.enc',
    },
  });
  assert.equal(callMsg.validateSync(), undefined);

  const idMsg = new RekhaChatMessage({
    booking: bookingDoc._id,
    senderUser: new mongoose.Types.ObjectId(),
    senderRole: 'System',
    messageType: 'helper_identity',
    helperIdentity: {
      helperId: new mongoose.Types.ObjectId(),
      helperCode: 'OEJA-RKH-12345',
      name: 'Asha Devi',
      photoUrl: 'https://cdn.example.com/asha.jpg',
      kycVerified: true,
      policeVerified: true,
    },
  });
  assert.equal(idMsg.validateSync(), undefined);

  const notif = new Notification({
    recipient: new mongoose.Types.ObjectId(),
    title: 'Action Needed: Confirm Rekha Task Closure',
    message: 'Your Rekha Helper ended the job. Please confirm closure.',
    type: 'RekhaJobClosure',
    priority: 'high',
    actionUrl: `/patient/rekha/bookings/${bookingDoc._id}`,
  });
  assert.equal(notif.validateSync(), undefined);

  const step = new VisitStep({
    eventId: 'evt-closure-1',
    booking: bookingDoc._id,
    step: 'pending_closure_confirmation',
    actorUser: new mongoose.Types.ObjectId(),
    actorRole: 'Helper',
    requestId: 'req-closure-1',
    occurredAt: new Date(),
    note: 'Timer frozen awaiting booker confirmation.',
  });
  assert.equal(step.validateSync(), undefined);

  const helperDoc = new Helper({ user: new mongoose.Types.ObjectId(), dateOfBirth: new Date('1995-01-01') });
  assert.equal(helperDoc.validateSync(), undefined);
});
