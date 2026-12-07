import Appointment from '../models/Appointment.js';
import Notification from '../models/Notification.js';
import { sendRealTimeNotification } from '../sockets/notification.socket.js';
import logger from '../utils/logger.js';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const ACTIVE = ['Scheduled', 'Accepted'];
const CLINIC_LEADS = [
  { lead: 4 * HOUR_MS, field: 'clinicReminder4hSentAt' },
  { lead: HOUR_MS, field: 'clinicReminder1hSentAt' },
];

const startOf = (appointment) => {
  const day = appointment.date.toISOString().slice(0, 10); // the calendar day is stored as UTC midnight
  const m = /^(\d{2}):(\d{2})$/.exec(appointment.timeSlot || '');
  if (!m) return null;
  const [y, mo, d] = day.split('-').map(Number);
  const h = Number(m[1]);
  const min = Number(m[2]);
  return appointment.mode === 'Offline'
    ? new Date(Date.UTC(y, mo - 1, d, h, min) - 330 * MINUTE_MS)
    : new Date(y, mo - 1, d, h, min);
};

const label = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
};

async function deliver(appointment, field, now, recipients) {
  if (appointment[field] || !recipients.some(([recipient]) => recipient)) return 0;
  // Claim each lead independently so multiple workers do not send duplicate reminders.
  const claimed = await Appointment.updateOne({
    _id: appointment._id, status: { $in: ACTIVE }, [field]: null,
  }, { $set: { [field]: now } });
  if (!claimed.modifiedCount) return 0;

  let sent = 0;
  for (const [recipient, message] of recipients) {
    if (!recipient) continue;
    try {
      await Notification.create({ recipient, message, type: 'Appointment', relatedId: appointment._id });
      sendRealTimeNotification(String(recipient), message);
      sent += 1;
    } catch (error) {
      logger.error('Appointment reminder failed', { appointmentId: String(appointment._id), error });
    }
  }
  return sent;
}

export const sendDueAppointmentReminders = async (now = new Date(), graceMs = 2 * MINUTE_MS) => {
  const from = new Date(now.getTime() - 24 * HOUR_MS);
  const to = new Date(now.getTime() + 48 * HOUR_MS);
  const candidates = await Appointment.find({
    status: { $in: ACTIVE },
    date: { $gte: from, $lte: to },
    $or: [
      { reminderSentAt: null },
      { mode: 'Offline', clinicReminder4hSentAt: null },
      { mode: 'Offline', clinicReminder1hSentAt: null },
    ],
  }).populate({ path: 'patient', select: 'user' })
    .populate({ path: 'doctor', select: 'user', populate: { path: 'user', select: 'firstName lastName' } });

  let sent = 0;
  for (const appointment of candidates) {
    const start = startOf(appointment);
    if (!start || start <= now) continue;
    const untilStart = start - now;
    const time = label(appointment.timeSlot);
    const patient = appointment.patient?.user;
    const doctor = appointment.doctor?.user;
    const doctorName = doctor ? `Dr. ${doctor.firstName} ${doctor.lastName || ''}`.trim() : 'your doctor';
    const clinicVisit = appointment.mode !== 'Online';

    if (appointment.mode === 'Offline') {
      // The polling interval allows a short delivery delay. Skip a deadline that passed
      // before booking or while the worker was offline.
      const due = CLINIC_LEADS.find(({ lead }) => untilStart <= lead && untilStart > lead - graceMs);
      if (due && (!appointment.createdAt || appointment.createdAt.getTime() <= start.getTime() - due.lead)) {
        sent += await deliver(appointment, due.field, now, [[patient,
          `Reminder: your clinic visit with ${doctorName} starts at ${time} IST. Open your appointment for the clinic address.`,
        ]]);
      }
    }

    if (untilStart <= 10 * MINUTE_MS) {
      const type = clinicVisit ? 'clinic visit' : 'online consultation';
      const doctorMessage = `Reminder: you have a ${type} at ${time}, in about 10 minutes.`;
      const recipients = [[doctor?._id, doctorMessage]];
      if (appointment.mode !== 'Offline') {
        const preparation = clinicVisit ? 'Please be on your way to the clinic.' : 'Please keep your phone and a good connection ready.';
        recipients.push([patient, `Reminder: your ${type} with ${doctorName} starts at ${time}, in about 10 minutes. ${preparation}`]);
      }
      sent += await deliver(appointment, 'reminderSentAt', now, recipients);
    }
  }
  return sent;
};

export const startAppointmentReminderWorker = ({ intervalMs = Number(process.env.APPOINTMENT_REMINDER_INTERVAL_MS) || 30_000 } = {}) => {
  const run = () => sendDueAppointmentReminders(new Date(), Math.max(2 * MINUTE_MS, intervalMs))
    .catch((error) => logger.error('Appointment reminder run failed', { error }));
  void run();
  const timer = setInterval(run, intervalMs);
  timer.unref?.();
  return timer;
};
