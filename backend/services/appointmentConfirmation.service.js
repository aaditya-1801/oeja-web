import { completionMail } from './appointmentCompletionMail.service.js';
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
    const meeting = await createZoomMeeting({ startTime, durationMinutes: 5 });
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
  const { startUrl, zoomProvisioningUntil, zoomWatchUntil, zoomCheckAt, approvalDueAt, approvalSentAt, approvalAttempts, confirmationDueAt, confirmationSentAt, confirmationAttempts, completionDueAt, completionSentAt, completionAttempts, meetingLink, password, ...details } = appointment.toObject();
  const visible = details.status === 'Accepted' || (details.status === 'Scheduled' && (!!details.demoPayment || details.paymentVerified));
  const videoReady = details.mode === 'Online' && visible && !details.zoomEndedAt && (!details.zoomEndsAt || details.zoomEndsAt > new Date()) && hasZoomMeeting(appointment);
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

const escapeHtml = value => String(value).replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[c]);

export function confirmationMail(appointment, approved = false) {
  const patient = appointment.patient.user;
  const doctor = appointment.doctor;
  const online = appointment.mode === 'Online';
  const demo = appointment.demoPayment;
  const free = demo?.method === 'free';
  const title = approved ? 'Appointment confirmed' : free ? 'Appointment request received'
    : demo ? 'Demo payment successful' : 'Payment successful';
  const kind = online ? 'Online consultation' : 'Clinic visit';
  const name = [doctor?.user?.firstName, doctor?.user?.lastName].filter(Boolean).join(' ');
  const greeting = 'Dear ' + (patient.firstName || 'Patient') + ',';
  const message = approved ? 'Your doctor has approved your request. Your appointment is confirmed.'
    : appointment.status === 'Accepted' ? 'Your request was received and has since been approved by your doctor.'
    : 'We have received your request. Your booking is partially complete and is awaiting doctor approval. We will notify you by email and in the app when your doctor confirms it.';
  const rows = [
    ['Visit', kind], ['Doctor', name ? 'Dr. ' + name : 'Your doctor'], ['Specialty', doctor?.specialization],
    ['Date and time', appointment.date.toISOString().slice(0, 10) + ' at ' + appointment.timeSlot + ' IST'],
    ['Duration', online ? '5 minutes' : appointment.durationMinutes && appointment.durationMinutes + ' minutes'],
    ['Clinic', !online && (doctor?.clinicName || doctor?.hospitalName)],
    ['Address', !online && (doctor?.clinicAddress || doctor?.workingLocation)],
    ['Consultation fee', free ? 'No payment required.' : Number.isFinite(appointment.consultationFee) && 'INR ' + appointment.consultationFee.toFixed(2)],
    ['Demo reference', demo?.reference], ['Booking reference', appointment._id],
  ].filter(([, value]) => value);
  const link = online && hasZoomMeeting(appointment) && appointment.meetingLink;
  const note = [
    demo && !free && 'This was a simulation. No money was charged.',
    online && 'Please join on time. Your Zoom consultation is limited to five minutes.',
    online && !link && 'The Zoom link is being prepared. Check My Appointments before your visit.',
    'Open My Appointments in Oeja SwasthSetu to review the latest details.',
  ].filter(Boolean).join(' ');
  const passcode = link && appointment.password && 'Meeting passcode: ' + appointment.password;
  const text = [greeting, title, message, ...rows.map(([label, value]) => label + ': ' + value),
    link && 'Join Zoom: ' + link, passcode, note, 'Kind regards,', 'Oeja SwasthSetu'].filter(Boolean).join('\n');
  const html = '<div style="background:#F3F5FA;padding:20px;font:15px/1.55 Arial,sans-serif;color:#10203F">' +
    '<div style="max-width:560px;margin:auto;background:white;border-radius:16px;overflow:hidden">' +
    '<div style="background:#0F2257;color:white;padding:24px">Oeja SwasthSetu<h2 style="margin:6px 0 0">' + title + '</h2></div>' +
    '<div style="padding:24px"><p>' + escapeHtml(greeting) + '</p><p>' + message + '</p>' +
    '<table style="width:100%;font-size:14px;border-collapse:collapse">' +
    rows.map(([label, value]) => '<tr><th align="left" style="padding:9px;color:#2C5FA8;background:#EAF1FC">' + label +
      '</th><td style="padding:9px;border-bottom:1px solid #EAF1FC;overflow-wrap:anywhere">' + escapeHtml(value) + '</td></tr>').join('') +
    '</table>' + (link ? '<p><a style="display:inline-block;background:#2C5FA8;color:white;border-radius:8px;text-decoration:none;padding:12px 20px" href="' +
      escapeHtml(link) + '">Go For Consultation</a></p>' : '') +
    (passcode ? '<p>' + escapeHtml(passcode) + '</p>' : '') +
    '<p style="color:#5A6B88">' + note + '</p>Kind regards,<br><strong>Oeja SwasthSetu</strong></div></div></div>';
  return {
    from: { name: 'Oeja SwasthSetu', address: process.env.EMAIL_USER },
    to: { address: patient.email },
    subject: title + ' | ' + kind + (!approved && appointment.status === 'Scheduled' ? ' | Awaiting doctor approval' : ''),
    text, html,
    messageId: '<appointment-' + (approved ? 'approval-' : '') + appointment._id + '@oeja.local>',
  };
}

const eligible = {
  status: { $in: ['Scheduled', 'Accepted'] },
  confirmationSentAt: null,
  $or: [{ paymentVerified: true }, { 'demoPayment.reference': { $exists: true } }],
};

// Claim one durable receipt at a time. A crashed process leaves a time-limited lease.
export async function deliverNextConfirmation(now = new Date(), approved = false) {
  const completed = approved === 'completed';
  const prefix = completed ? 'completion' : approved ? 'approval' : 'confirmation';
  const due = prefix + 'DueAt';
  const sent = prefix + 'SentAt';
  const attemptsField = prefix + 'Attempts';
  const criteria = completed ? { status: 'Completed', mode: 'Online', completionSentAt: null } : approved ? { status: 'Accepted', approvalSentAt: null } : eligible;
  const until = new Date(now.getTime() + 5 * 60_000);
  const appointment = await Appointment.findOneAndUpdate(
    { ...criteria, [due]: { $lte: now } },
    { $set: { [due]: until }, $inc: { [attemptsField]: 1 } },
    { new: true, sort: { [due]: 1 }, timestamps: false },
  ).select('+' + attemptsField);
  if (!appointment) return false;
  const lease = { _id: appointment._id, [due]: until };
  try {
    if (!completed && appointment.mode === 'Online' && !hasZoomMeeting(appointment)) {
      await confirmedAppointment(appointment);
    }
    const query = Appointment.findOne({ ...criteria, ...lease })
      .populate({ path: 'patient', select: 'user', populate: { path: 'user', select: 'firstName email' } })
      .populate({ path: 'doctor', select: 'user specialization hospitalName clinicName clinicAddress workingLocation',
        populate: { path: 'user', select: 'firstName lastName' } });
    const current = await (completed ? query.populate('guestUser', 'name email isVerified') : query);
    if (!current) return true;
    if (!completed && !current.patient?.user?.email) throw new Error('Missing recipient');
    const mail = completed ? await completionMail(current) : confirmationMail(current, approved);
    if (!mail) {
      await Appointment.updateOne(lease, { $unset: { [due]: 1 } }, { timestamps: false });
      return true;
    }
    await transporter.sendMail(mail);
    await Appointment.updateOne(lease, {
      $set: { [sent]: new Date() }, $unset: { [due]: 1 },
    }, { timestamps: false });
  } catch {
    const attempts = appointment[attemptsField];
    const delay = Math.min(30_000 * 2 ** attempts, 3_600_000);
    await Appointment.updateOne(lease, attempts >= 12
      ? { $unset: { [due]: 1 } }
      : { $set: { [due]: new Date(now.getTime() + delay) } }, { timestamps: false });
    logger.warn('Appointment email delivery failed', { appointmentId: appointment._id, stage: prefix, attempts });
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
        const submitted = await deliverNextConfirmation();
        const approved = await deliverNextConfirmation(new Date(), true);
        const completed = await deliverNextConfirmation(new Date(), 'completed');
        if (!submitted && !approved && !completed) break;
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
