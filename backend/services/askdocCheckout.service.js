import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import AskDocCheckout from '../models/AskDocCheckout.js';
import Doctor from '../models/Doctor.js';
import Patient from '../models/Patient.js';
import Appointment from '../models/Appointment.js';
import Notification from '../models/Notification.js';
import { AuthError } from '../src/modules/auth/otp.store.js';
import { razorpayInstance } from './payment.service.js';
import { isAskDocPreview } from './askdocOtp.service.js';
import { createZoomMeeting, hasZoomMeeting, isZoomUrl, zoomConfigured } from './zoom.service.js';
import { sendEmailNotification } from './email.service.js';
import { sendRealTimeNotification } from '../sockets/notification.socket.js';
import logger from '../utils/logger.js';

const MINUTE = 60_000;
const VIDEO_MINUTES = 30;
const LEASE_MS = 90_000;
const objectId = (value) => typeof value === 'string' && /^[a-f\d]{24}$/i.test(value);
const failure = (status, code, message) => new AuthError(status, code, message);
const online = { isVerified: true, isOnline: true, verificationStatus: 'Approved' };
const noLease = () => ({ $or: [{ leaseUntil: null }, { leaseUntil: { $lt: new Date() } }] });
const releaseLease = { lease: '', leaseUntil: '' };

function callbackUrl() {
  try {
    const base = new URL(process.env.ASKDOC_PUBLIC_API_BASE_URL);
    return base.protocol === 'https:' && !base.username && !base.password && !base.search && !base.hash
      ? `${base.href.replace(/\/+$/, '')}/askdoc/checkout/callback` : null;
  } catch {
    return null;
  }
}

export function askDocCheckoutAvailable() {
  const key = process.env.RAZORPAY_KEY_ID?.trim() || '';
  return !!(razorpayInstance && callbackUrl() && zoomConfigured() &&
    (key.startsWith('rzp_live_') || (key.startsWith('rzp_test_') && process.env.ASKDOC_ALLOW_RAZORPAY_TEST === 'true')));
}

function approvedUrl(value, domains) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
      domains.some(domain => url.hostname === domain || url.hostname.endsWith(`.${domain}`));
  } catch {
    return false;
  }
}

export async function availableAskDocDoctors() {
  const now = new Date();
  const [reserved, treating] = await Promise.all([
    AskDocCheckout.distinct('doctor', { active: true, $or: [{ expiresAt: { $gt: now } }, { status: { $in: ['paid', 'confirming'] } }] }),
    Appointment.distinct('doctor', { status: 'Accepted', testName: 'AskDoc consultation', date: { $gt: new Date(now.getTime() - VIDEO_MINUTES * MINUTE) } }),
  ]);
  const doctors = await Doctor.find({ ...online, _id: { $nin: [...reserved, ...treating] } }).populate('user', 'firstName lastName');
  return doctors.filter(doctor => doctor.user && (!doctor.consultationModes?.length || doctor.consultationModes.includes('Online'))).map(doctor => ({
    _id: doctor._id, name: `${doctor.user.firstName} ${doctor.user.lastName || ''}`.trim(), specialization: doctor.specialization,
    experienceYears: doctor.experienceYears, consultationFee: doctor.consultationFee, averageRating: doctor.averageRating,
    totalReviews: doctor.totalReviews, bio: doctor.bio,
    qualifications: doctor.qualifications?.map(item => item.degree).filter(Boolean),
  }));
}

export async function askDocActor(req) {
  if (req.isGuest && req.guest) return { owner: `guest:${req.guest._id}`, guestUser: req.guest._id, name: req.guest.name };
  if (req.user?.role !== 'Patient') throw failure(403, 'ASKDOC_PATIENT_ONLY', 'AskDoc is available to patients and verified guests.');
  const patient = await Patient.findOne({ user: req.user._id }).select('_id');
  if (!patient) throw failure(403, 'ASKDOC_PROFILE_REQUIRED', 'Complete your patient profile before using AskDoc.');
  return { owner: `patient:${patient._id}`, patient: patient._id, name: `${req.user.firstName || ''} ${req.user.lastName || ''}`.trim() || 'Patient' };
}

async function ownedCheckout(actor, id) {
  if (!objectId(id)) throw failure(404, 'ASKDOC_NOT_FOUND', 'Consultation checkout not found.');
  const checkout = await AskDocCheckout.findOne({ _id: id, owner: actor.owner });
  if (!checkout) throw failure(404, 'ASKDOC_NOT_FOUND', 'Consultation checkout not found.');
  return checkout;
}

export async function checkoutView(checkout) {
  if (!checkout) return null;
  const view = {
    id: String(checkout._id), doctorId: String(checkout.doctor), doctorName: checkout.doctorName,
    specialty: checkout.specialty, amount: checkout.amount, currency: 'INR', status: checkout.status,
    expiresAt: checkout.expiresAt.toISOString(),
  };
  if (checkout.status === 'awaiting_payment') view.paymentUrl = checkout.paymentUrl;
  if (checkout.status === 'confirmed') {
    const appointment = await Appointment.findById(checkout._id).select('mode status meetingId meetingLink password provider');
    if (appointment) {
      view.appointment = { id: String(appointment._id), status: appointment.status };
      if (appointment.status === 'Accepted' && hasZoomMeeting(appointment)) {
        view.appointment.meetingLink = appointment.meetingLink;
        view.appointment.password = appointment.password;
      }
    }
  }
  return view;
}

async function syncPayment(checkout, expectedPaymentId) {
  if (checkout.status !== 'awaiting_payment' || !checkout.paymentLinkId || !razorpayInstance) return checkout;
  const link = await razorpayInstance.paymentLink.fetch(checkout.paymentLinkId);
  if (link.id !== checkout.paymentLinkId || link.reference_id !== String(checkout._id) ||
      link.amount !== checkout.amount || link.currency !== 'INR') {
    throw failure(409, 'ASKDOC_PAYMENT_MISMATCH', 'The payment link could not be verified.');
  }
  if (link.status === 'paid' && link.amount_paid === checkout.amount) {
    const linkedId = link.payments?.find(payment => payment.amount === checkout.amount && payment.status === 'captured')?.payment_id;
    let payment;
    if (linkedId) {
      payment = await razorpayInstance.payments.fetch(linkedId);
    } else if (link.order_id) {
      // Some paid payment-link responses have an empty payments array.
      const orderPayments = await razorpayInstance.orders.fetchPayments(link.order_id);
      payment = orderPayments.items?.find(item => item.status === 'captured' && item.amount === checkout.amount);
    }
    if (!payment) return checkout; // A payment that has not been captured is still pending.
    const paymentId = linkedId || payment.id;
    if (!paymentId || (expectedPaymentId && expectedPaymentId !== paymentId)) {
      throw failure(409, 'ASKDOC_PAYMENT_MISMATCH', 'The payment could not be verified.');
    }
    if (payment.id !== paymentId || payment.status !== 'captured' || payment.currency !== 'INR' ||
        payment.amount !== checkout.amount || payment.amount_refunded !== 0 ||
        (link.order_id && payment.order_id !== link.order_id)) {
      throw failure(409, 'ASKDOC_PAYMENT_MISMATCH', 'The payment could not be verified.');
    }
    await AskDocCheckout.updateOne({ _id: checkout._id, status: 'awaiting_payment' }, { $set: { status: 'paid', paymentId } });
  } else if (link.status === 'expired' || link.status === 'cancelled') {
    await AskDocCheckout.updateOne({ _id: checkout._id, status: 'awaiting_payment' },
      { $set: { status: link.status, active: false } });
  }
  return AskDocCheckout.findById(checkout._id);
}

async function preparePayment(checkout) {
  if (checkout.demoReference) return checkout;
  if (checkout.status !== 'preparing' || !askDocCheckoutAvailable()) return checkout;
  const lease = randomUUID();
  const claimed = await AskDocCheckout.findOneAndUpdate(
    { _id: checkout._id, status: 'preparing', ...noLease() },
    { $set: { lease, leaseUntil: new Date(Date.now() + LEASE_MS) } }, { new: true },
  );
  if (!claimed) return AskDocCheckout.findById(checkout._id);

  const ref = String(checkout._id);
  try {
    // Recover a provider link if a previous response was lost before it reached MongoDB.
    let link;
    if (claimed.providerAttempted) {
      const links = await razorpayInstance.paymentLink.all({ reference_id: ref, count: 10 });
      link = links.payment_links?.find(item => item.reference_id === ref);
    }
    if (!link && checkout.expiresAt.getTime() <= Date.now()) {
      return await AskDocCheckout.findOneAndUpdate({ _id: checkout._id, lease },
        { $set: { status: 'expired', active: false }, $unset: releaseLease }, { new: true })
        ?? await AskDocCheckout.findById(checkout._id);
    }
    const write = await AskDocCheckout.updateOne({ _id: checkout._id, lease }, { $set: { providerAttempted: true } });
    if (!write.matchedCount) return AskDocCheckout.findById(checkout._id);
    link ??= await razorpayInstance.paymentLink.create({
      amount: checkout.amount, currency: 'INR', reference_id: ref, description: 'Oeja AskDoc consultation',
      expire_by: Math.floor(checkout.expiresAt.getTime() / 1000), accept_partial: false,
      callback_url: callbackUrl(), callback_method: 'get', notify: { sms: false, email: false }, reminder_enable: false,
    });
    if (!link.id || link.reference_id !== ref || link.amount !== checkout.amount ||
        link.currency !== 'INR' || !approvedUrl(link.short_url, ['rzp.io', 'razorpay.com'])) {
      throw failure(502, 'ASKDOC_PAYMENT_LINK_INVALID', 'Razorpay returned an invalid checkout link.');
    }
    return await AskDocCheckout.findOneAndUpdate({ _id: checkout._id, lease },
      { $set: { status: 'awaiting_payment', paymentLinkId: link.id, paymentUrl: link.short_url }, $unset: releaseLease }, { new: true })
      ?? await AskDocCheckout.findById(checkout._id);
  } catch (error) {
    await AskDocCheckout.updateOne({ _id: checkout._id, lease }, { $unset: releaseLease });
    throw error;
  }
}

export async function getCheckout(actor, id) {
  const checkout = id ? await ownedCheckout(actor, id)
    : await AskDocCheckout.findOne({ owner: actor.owner, demoReference: { $exists: false } }).sort({ active: -1, createdAt: -1 });
  return checkout && !checkout.demoReference ? checkoutView(await syncPayment(checkout)) : null;
}

async function expireDemoReservations(actor, doctorId) {
  await AskDocCheckout.updateMany({
    active: true, demoReference: { $exists: true }, expiresAt: { $lte: new Date() },
    $and: [noLease(), { $or: [{ owner: actor.owner }, { doctor: doctorId }] }],
  }, { $set: { active: false, status: 'expired' } });
}

export async function startCheckout(actor, { doctorId, symptoms }) {
  if (!askDocCheckoutAvailable()) throw failure(503, 'ASKDOC_CHECKOUT_UNAVAILABLE', 'AskDoc payments and video calls aren’t available right now.');
  await AskDocCheckout.init(); // Ensure the active-checkout indexes exist before reserving a doctor.
  if (!objectId(doctorId) || (symptoms !== undefined && (typeof symptoms !== 'string' || symptoms.length > 500))) {
    throw failure(400, 'ASKDOC_INVALID_SELECTION', 'Choose an available doctor and enter up to 500 characters for symptoms.');
  }

  await expireDemoReservations(actor, doctorId);
  let existing = await AskDocCheckout.findOne({ owner: actor.owner, active: true });
  if (existing) {
    if (existing.demoReference) throw failure(409, 'ASKDOC_BUSY', 'A demo consultation is being prepared.');
    existing = await syncPayment(await preparePayment(existing));
    if (existing.active) return checkoutView(existing);
  }
  const details = await consultationDetails(actor, doctorId, symptoms);
  try {
    const checkout = await AskDocCheckout.create({ ...details, expiresAt: new Date(Date.now() + 15 * MINUTE) });
    return checkoutView(await preparePayment(checkout));
  } catch (error) {
    if (error?.code !== 11000) throw error;
    throw failure(409, 'ASKDOC_CHECKOUT_CONFLICT', 'Another checkout started. Refresh before trying again.');
  }
}

async function consultationDetails(actor, doctorId, symptoms) {
  const doctor = await Doctor.findOne({ _id: doctorId, ...online }).populate('user', 'firstName lastName');
  if (!doctor?.user || doctor.consultationModes?.length && !doctor.consultationModes.includes('Online')) {
    throw failure(409, 'ASKDOC_DOCTOR_UNAVAILABLE', 'This doctor is no longer available. Choose another doctor.');
  }
  const amount = Math.round(doctor.consultationFee * 100);
  if (!Number.isSafeInteger(amount) || amount < 100) {
    throw failure(409, 'ASKDOC_FEE_UNAVAILABLE', 'This doctor’s fee is unavailable. Choose another doctor.');
  }
  const occupied = await AskDocCheckout.findOne({ doctor: doctorId, active: true });
  if (occupied) {
    const current = occupied.status === 'preparing' && occupied.expiresAt <= new Date()
      ? await preparePayment(occupied) : occupied;
    if ((await syncPayment(current)).active) {
      throw failure(409, 'ASKDOC_DOCTOR_BUSY', 'This doctor is finishing another request. Choose another doctor.');
    }
  }
  if (await Appointment.exists({ doctor: doctorId, status: 'Accepted', testName: 'AskDoc consultation',
    date: { $gt: new Date(Date.now() - VIDEO_MINUTES * MINUTE) } })) {
    throw failure(409, 'ASKDOC_DOCTOR_BUSY', 'This doctor is in a consultation. Choose another doctor.');
  }

  return {
    owner: actor.owner, patient: actor.patient, guestUser: actor.guestUser, doctor: doctorId,
    doctorName: `Dr. ${doctor.user.firstName} ${doctor.user.lastName || ''}`.trim(),
    specialty: doctor.specialization, symptoms: symptoms?.trim() || '', amount,
  };
}

function saveConsultation(checkout, meeting, start) {
  return Appointment.findOneAndUpdate({ _id: checkout._id }, { $setOnInsert: {
    patient: checkout.patient, guestUser: checkout.guestUser, doctor: checkout.doctor, date: start,
    timeSlot: start.toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' }),
    status: 'Accepted', mode: 'Online', testName: 'AskDoc consultation', consultationFee: checkout.amount / 100,
    symptoms: checkout.symptoms, meetingId: meeting.id, meetingLink: meeting.joinUrl,
    password: meeting.password, provider: 'zoom',
    ...(checkout.demoReference && { demoPayment: {
      method: checkout.demoMethod, reference: checkout.demoReference,
      amount: checkout.amount / 100, completedAt: checkout.createdAt,
    } }),
  } }, { upsert: true, new: true });
}

// Only the request that confirmed the checkout should notify the doctor.
// SMTP must not delay the patient's response or cause a checkout retry.
async function notifyAskDocDoctor(user, appointment, demo) {
  const visit = demo ? 'AskDoc demo consultation' : 'AskDoc consultation';
  const date = appointment.date.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium' });
  const time = appointment.timeSlot + ' IST';
  const message = `Your ${visit} starts at ${time}. Open your schedule to host it.`;
  if (user.email) {
    const body = `Your ${visit} is confirmed for ${date} at ${time} (${VIDEO_MINUTES} minutes). ` +
      `Please open your doctor schedule now and start Zoom from appointment ${appointment._id}. ` +
      'The patient will need you to admit them.' + (demo ? ' This is a demo booking. No money was charged.' : '');
    void sendEmailNotification(user.email, `${visit} at ${time} - please prepare now`, body)
      .catch(() => logger.warn('AskDoc doctor email failed', { appointmentId: appointment._id }));
  } else {
    logger.warn('AskDoc doctor email missing', { appointmentId: appointment._id });
  }
  await Notification.create({ recipient: user._id, type: 'Appointment', relatedId: appointment._id, message });
  sendRealTimeNotification(String(user._id), message);
}

async function demoView(checkout, setupError) {
  if (!checkout) return null;
  const view = await checkoutView(checkout);
  const startsAt = checkout.startsAt ?? new Date(checkout.createdAt.getTime() + 2 * MINUTE);
  return { ...view, reference: checkout.demoReference, method: checkout.demoMethod,
    completedAt: checkout.createdAt.toISOString(), startsAt: startsAt.toISOString(), serverTime: new Date().toISOString(),
    ...(setupError && { setupError }) };
}

export async function latestDemoConsultation(actor, id) {
  if (id && !objectId(id)) return null;
  const current = await AskDocCheckout.findOne({
    owner: actor.owner, ...(id && { _id: id }), demoReference: { $exists: true },
    $or: [
      { status: 'confirmed', startsAt: { $gt: new Date(Date.now() - VIDEO_MINUTES * MINUTE) } },
      { status: 'preparing', active: true, expiresAt: { $gt: new Date() } },
    ],
  }).sort({ createdAt: -1 });
  const result = await demoView(current);
  return result?.status === 'confirmed' && !result.appointment?.meetingLink ? null : result;
}

// Simulation is recorded before Zoom setup. It never enters the real paid state or calls Razorpay.
export async function startDemoConsultation(actor, { doctorId, symptoms = '', method, reference, expectedFee, prepare = true }) {
  if (!isAskDocPreview()) throw failure(403, 'ASKDOC_DEMO_DISABLED', 'Demo checkout is disabled.');
  if (!objectId(doctorId) || typeof symptoms !== 'string' || symptoms.length > 500 || typeof prepare !== 'boolean' ||
      !['upi', 'card', 'netbanking'].includes(method) || typeof reference !== 'string' ||
      !/^demo-[a-zA-Z0-9-]{8,80}$/.test(reference) || !Number.isFinite(expectedFee)) {
    throw failure(400, 'ASKDOC_INVALID_DEMO', 'Check the doctor, fee and demo payment method.');
  }
  await AskDocCheckout.init();
  await expireDemoReservations(actor, doctorId);
  const identity = { owner: actor.owner, demoReference: reference };
  let checkout = await AskDocCheckout.findOne(identity);
  if (!checkout) {
    const details = await consultationDetails(actor, doctorId, symptoms);
    if (details.amount !== Math.round(expectedFee * 100)) {
      throw failure(409, 'ASKDOC_FEE_CHANGED', 'The fee changed. Go back to review the new fee.');
    }
    const verifiedAt = Date.now();
    try {
      checkout = await AskDocCheckout.create({ ...details, demoReference: reference, demoMethod: method,
        startsAt: new Date(verifiedAt + 2 * MINUTE), expiresAt: new Date(verifiedAt + 5 * MINUTE) });
    } catch (error) {
      if (error.code !== 11000) throw error;
      checkout = await AskDocCheckout.findOne(identity);
      if (!checkout) throw failure(409, 'ASKDOC_BUSY', 'A consultation is already being prepared. Refresh or retry.');
    }
  }
  if (String(checkout.doctor) !== doctorId || checkout.demoMethod !== method || checkout.amount !== Math.round(expectedFee * 100)) {
    throw failure(409, 'ASKDOC_DEMO_MISMATCH', 'Choose the original consultation or start a new demo.');
  }
  if (checkout.status === 'confirmed') return demoView(checkout);
  if (!checkout.active || checkout.expiresAt <= new Date()) {
    return demoView(checkout, 'This consultation has expired. Return to AskDoc to choose a doctor again.');
  }
  if (!prepare) return demoView(checkout);
  const lease = randomUUID();
  const claimed = await AskDocCheckout.findOneAndUpdate({
    _id: checkout._id, active: true, status: 'preparing', expiresAt: { $gt: new Date() }, ...noLease(),
  }, { $set: { lease, leaseUntil: new Date(Date.now() + LEASE_MS) } }, { new: true });
  if (!claimed) {
    const current = await AskDocCheckout.findOne(identity);
    return demoView(current || checkout);
  }
  try {
    const doctor = await Doctor.findOne({ _id: doctorId, ...online }).populate('user', '_id email');
    if (!doctor?.user) throw failure(409, 'ASKDOC_DOCTOR_UNAVAILABLE', 'The doctor is offline. Retry when they return or choose another doctor.');
    if (!zoomConfigured()) throw failure(503, 'ZOOM_UNAVAILABLE', 'Zoom is unavailable. You can still download your receipt.');
    const startsAt = claimed.startsAt ?? new Date(claimed.createdAt.getTime() + 2 * MINUTE);
    let meeting = claimed.meeting;
    if (!isZoomUrl(meeting?.joinUrl) || !/^\d+$/.test(meeting?.id || '')) {
      const created = await createZoomMeeting({ startTime: new Date(Math.max(Date.now(), startsAt.getTime())), durationMinutes: VIDEO_MINUTES });
      meeting = { id: created.meetingId, joinUrl: created.joinUrl, password: created.password };
      const write = await AskDocCheckout.updateOne({ _id: claimed._id, lease, active: true }, { $set: { startsAt, meeting } });
      if (!write.matchedCount) throw failure(409, 'ASKDOC_BUSY', 'Refresh your consultation.');
    }
    const appointment = await saveConsultation(claimed, meeting, startsAt);
    const confirmed = await AskDocCheckout.findOneAndUpdate({ _id: claimed._id, lease, active: true },
      { $set: { active: false, status: 'confirmed' }, $unset: releaseLease }, { new: true });
    if (confirmed) {
      void notifyAskDocDoctor(doctor.user, appointment, true)
        .catch(() => logger.warn('AskDoc demo notification failed'));
    }
    return demoView(confirmed || await AskDocCheckout.findOne(identity) || claimed);
  } catch (error) {
    await AskDocCheckout.updateOne({ _id: claimed._id, lease }, { $unset: releaseLease });
    logger.warn('AskDoc demo meeting setup failed', { code: error.code, errorName: error.name });
    return demoView(claimed, error instanceof AuthError ? error.message : 'Could not prepare Zoom. Retry meeting setup.');
  }
}

export async function cancelCheckout(actor, id) {
  let checkout = await syncPayment(await ownedCheckout(actor, id));
  if (checkout.status !== 'awaiting_payment' || !razorpayInstance) return checkoutView(checkout);
  try {
    await razorpayInstance.paymentLink.cancel(checkout.paymentLinkId);
  } catch (error) {
    checkout = await syncPayment(checkout);
    if (checkout.status === 'awaiting_payment') throw error;
  }
  return checkoutView(await syncPayment(checkout));
}

export async function confirmCheckout(actor, { checkoutId, doctorId }) {
  const checkout = await syncPayment(await ownedCheckout(actor, checkoutId));
  if (String(checkout.doctor) !== doctorId) throw failure(409, 'ASKDOC_DOCTOR_MISMATCH', 'The payment is for a different doctor.');
  if (checkout.status === 'confirmed') return checkoutView(checkout);
  if (checkout.status !== 'paid' && checkout.status !== 'confirming') {
    throw failure(409, 'ASKDOC_PAYMENT_PENDING', 'Wait until Razorpay verifies your payment.');
  }

  const lease = randomUUID();
  const claimed = await AskDocCheckout.findOneAndUpdate({ _id: checkout._id, status: { $in: ['paid', 'confirming'] }, ...noLease() },
    { $set: { lease, leaseUntil: new Date(Date.now() + LEASE_MS), status: 'confirming' } }, { new: true });
  if (!claimed) return checkoutView(await AskDocCheckout.findById(checkout._id));

  try {
    let appointment = await Appointment.findById(checkout._id);
    let doctor;
    if (!appointment) {
      const payment = razorpayInstance && claimed.paymentId ? await razorpayInstance.payments.fetch(claimed.paymentId) : null;
      if (!payment || payment.id !== claimed.paymentId || payment.status !== 'captured' ||
          payment.amount !== claimed.amount || payment.currency !== 'INR' || payment.amount_refunded !== 0) {
        throw failure(409, 'ASKDOC_PAYMENT_UNAVAILABLE', 'The payment could not be confirmed. Contact support with your reference before paying again.');
      }
      doctor = await Doctor.findOne({ _id: doctorId, ...online }).populate('user', '_id email');
      if (!doctor?.user || doctor.consultationModes?.length && !doctor.consultationModes.includes('Online')) {
        throw failure(409, 'ASKDOC_DOCTOR_UNAVAILABLE', 'Payment was received, but the doctor is offline. Retry when they return or contact support with your reference.');
      }
      let meeting = claimed.meeting;
      if (!isZoomUrl(meeting?.joinUrl) || !/^\d+$/.test(meeting?.id || '')) {
        const created = await createZoomMeeting({ durationMinutes: VIDEO_MINUTES });
        meeting = { id: created.meetingId, joinUrl: created.joinUrl, password: created.password };
        const write = await AskDocCheckout.updateOne({ _id: checkout._id, lease }, { $set: { meeting } });
        if (!write.matchedCount) return checkoutView(await AskDocCheckout.findById(checkout._id));
      }
      appointment = await saveConsultation(checkout, meeting, new Date());
    } else {
      doctor = await Doctor.findById(doctorId).populate('user', '_id email');
    }

    const confirmed = await AskDocCheckout.findOneAndUpdate({ _id: checkout._id, lease },
      { $set: { status: 'confirmed', active: false }, $unset: releaseLease }, { new: true });
    if (confirmed && doctor?.user) {
      void notifyAskDocDoctor(doctor.user, appointment, false)
        .catch(() => logger.warn('AskDoc notification failed'));
    }
    return checkoutView(confirmed ?? await AskDocCheckout.findById(checkout._id));
  } catch (error) {
    await AskDocCheckout.updateOne({ _id: checkout._id, lease }, { $set: { status: 'paid' }, $unset: releaseLease });
    if (error instanceof AuthError) throw error;
    logger.warn('AskDoc confirmation unavailable', { errorName: error?.name });
    throw failure(503, 'ASKDOC_CONFIRMATION_UNAVAILABLE', 'Payment was received. Retry confirmation without paying again.');
  }
}

export async function verifyCheckoutCallback(query) {
  const ref = query.razorpay_payment_link_reference_id;
  const link = query.razorpay_payment_link_id;
  const payment = query.razorpay_payment_id;
  const status = query.razorpay_payment_link_status;
  const signature = query.razorpay_signature;
  const secret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!secret || !objectId(ref) || typeof link !== 'string' || !/^plink_[a-z\d]+$/i.test(link) ||
      typeof payment !== 'string' || !/^pay_[a-z\d]+$/i.test(payment) || status !== 'paid' ||
      typeof signature !== 'string' || !/^[a-f\d]{64}$/i.test(signature)) return false;
  const expected = createHmac('sha256', secret).update([link, ref, status, payment].join('|')).digest();
  if (!timingSafeEqual(expected, Buffer.from(signature, 'hex'))) return false;
  const checkout = await AskDocCheckout.findOne({ _id: ref, paymentLinkId: link });
  if (!checkout || (checkout.paymentId && checkout.paymentId !== payment)) return false;
  const current = await syncPayment(checkout, payment);
  return current.paymentId === payment;
}
