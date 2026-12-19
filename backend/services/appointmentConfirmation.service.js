import transporter from '../config/emailConfig.js';
import Appointment from '../models/Appointment.js';
import { appointmentSlotStart } from '../utils/appointmentSlots.js';
import { createZoomMeeting, hasZoomMeeting, zoomConfigured } from './zoom.service.js';
import logger from '../utils/logger.js';

// Share the appointment's provisioning lease with doctor acceptance and patient retries.
export async function prepareMeeting(appointment) {
  if (appointment.mode !== 'Online' || hasZoomMeeting(appointment) || !zoomConfigured()) return appointment;
  const startTime = appointmentSlotStart(appointment.date, appointment.timeSlot);
  if (!startTime || startTime <= new Date()) return appointment;
  const lease = { _id: appointment._id, zoomProvisioningUntil: new Date(Date.now() + 60_000) };
  const active = { mode: 'Online', status: { $in: ['Scheduled', 'Accepted'] } };
  const claim = await Appointment.updateOne({
    _id: appointment._id, ...active, meetingLink: { $in: ['', null] },
    $or: [{ zoomProvisioningUntil: null }, { zoomProvisioningUntil: { $lte: new Date() } }],
  }, { $set: { zoomProvisioningUntil: lease.zoomProvisioningUntil } }, { timestamps: false });
  if (!claim.matchedCount) return Appointment.findOne({ _id: appointment._id, ...active });
  try {
    const meeting = await createZoomMeeting({ startTime, durationMinutes: appointment.durationMinutes });
    return await Appointment.findOneAndUpdate({ ...lease, ...active }, {
      $set: { meetingId: meeting.meetingId, meetingLink: meeting.joinUrl, password: meeting.password, provider: meeting.provider },
      $unset: { zoomProvisioningUntil: '' },
    }, { new: true });
  } catch (error) {
    await Appointment.updateOne(lease, { $unset: { zoomProvisioningUntil: '' } }, { timestamps: false }).catch(() => {});
    throw error;
  }
}

export const publicAppointment = (appointment) => {
  const { startUrl, zoomProvisioningUntil, confirmationDueAt, confirmationSentAt, confirmationAttempts, meetingLink, password, ...details } = appointment.toObject();
  const visible = details.status === 'Accepted' || (details.status === 'Scheduled' && (!!details.demoPayment || details.paymentVerified));
  const videoReady = details.mode === 'Online' && visible && hasZoomMeeting(appointment);
  return { ...details, videoReady, meetingLink: videoReady ? meetingLink : '', password: videoReady ? password : '' };
};

export async function confirmedAppointment(appointment) {
  try {
    return await prepareMeeting(appointment);
  } catch {
    logger.warn('Appointment Zoom preparation deferred', { appointmentId: appointment._id });
    return appointment;
  }
}

export function confirmationMail(appointment) {
  const patient = appointment.patient?.user;
  const doctor = appointment.doctor;
  const online = appointment.mode === 'Online';
  const demo = appointment.demoPayment;
  const free = demo?.method === 'free';
  const title = free ? 'Appointment booked' : demo ? 'Demo payment successful' : 'Payment successful';
  const kind = online ? 'Online consultation' : 'Clinic visit';
  const name = [doctor?.user?.firstName, doctor?.user?.lastName].filter(Boolean).join(' ');
  const lines = [
    'Hello ' + (patient?.firstName || 'there') + ',',
    title + (demo && !free ? '. This was a simulation. No money was charged.' : '.'),
    kind + ' with ' + (name ? 'Dr. ' + name : 'your doctor'),
    doctor?.specialization,
    'Date and time: ' + appointment.date.toISOString().slice(0, 10) + ' at ' + appointment.timeSlot + ' IST',
    appointment.durationMinutes && 'Duration: ' + appointment.durationMinutes + ' minutes',
    'Booking reference: ' + appointment._id,
    free ? 'No payment required.' : 'Consultation fee: INR ' + appointment.consultationFee.toFixed(2),
    demo && 'Demo reference: ' + demo.reference,
    !online && doctor?.clinicName,
    !online && (doctor?.clinicAddress || doctor?.workingLocation),
    online && 'Join Zoom: ' + appointment.meetingLink,
    online && appointment.password && 'Meeting passcode: ' + appointment.password,
    'Open My appointments in Oeja to see your latest booking details.',
  ];
  return {
    from: { name: 'Oeja SwasthSetu', address: process.env.EMAIL_USER },
    to: { address: patient.email },
    subject: title + ' | ' + kind,
    text: lines.filter(Boolean).join('\n'),
    messageId: '<appointment-' + appointment._id + '@oeja.local>',
  };
}

const eligible = {
  status: { $in: ['Scheduled', 'Accepted'] },
  confirmationSentAt: null,
  $or: [{ paymentVerified: true }, { 'demoPayment.reference': { $exists: true } }],
};

// Claim one durable receipt at a time. A crashed process leaves a time-limited lease.
export async function deliverNextConfirmation(now = new Date()) {
  const until = new Date(now.getTime() + 5 * 60_000);
  const appointment = await Appointment.findOneAndUpdate(
    { ...eligible, confirmationDueAt: { $lte: now } },
    { $set: { confirmationDueAt: until }, $inc: { confirmationAttempts: 1 } },
    { new: true, sort: { confirmationDueAt: 1 }, timestamps: false },
  ).select('+confirmationAttempts');
  if (!appointment) return false;
  const lease = { _id: appointment._id, confirmationDueAt: until };
  try {
    if (appointment.mode === 'Online' && !hasZoomMeeting(appointment)) {
      await prepareMeeting(appointment);
    }
    const current = await Appointment.findOne({ ...eligible, ...lease })
      .populate({ path: 'patient', select: 'user', populate: { path: 'user', select: 'firstName email' } })
      .populate({ path: 'doctor', select: 'user specialization clinicName clinicAddress workingLocation',
        populate: { path: 'user', select: 'firstName lastName' } });
    if (!current) return true;
    if (current.mode === 'Online' && !hasZoomMeeting(current)) throw new Error('Zoom pending');
    if (!current.patient?.user?.email) throw new Error('Missing recipient');
    await transporter.sendMail(confirmationMail(current));
    await Appointment.updateOne(lease, {
      $set: { confirmationSentAt: new Date() }, $unset: { confirmationDueAt: 1 },
    }, { timestamps: false });
  } catch {
    const attempts = appointment.confirmationAttempts;
    const delay = Math.min(30_000 * 2 ** attempts, 3_600_000);
    await Appointment.updateOne(lease, attempts >= 12
      ? { $unset: { confirmationDueAt: 1 } }
      : { $set: { confirmationDueAt: new Date(now.getTime() + delay) } }, { timestamps: false });
    logger.warn('Appointment confirmation delivery failed', { appointmentId: appointment._id, attempts });
  }
  return true;
}

export function startAppointmentConfirmationWorker() {
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      for (let n = 0; n < 20; n++) {
        if (!await deliverNextConfirmation()) break;
      }
    } catch {
      logger.warn('Appointment confirmation queue unavailable');
    } finally {
      running = false;
    }
  };
  void run();
  const timer = setInterval(run, 10_000);
  timer.unref();
  return timer;
}
