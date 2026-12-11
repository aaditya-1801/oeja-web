// Slot generation for patient appointment booking. Everything is driven by the doctor's saved
// availability (per weekday: isAvailable, startTime, endTime) and slotDuration (minutes).
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const toMinutes = (hhmm) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
export const slotMinutes = (doctor) =>
  Number.isInteger(doctor.slotDuration) && doctor.slotDuration > 0 ? doctor.slotDuration : 30;

export function overlapsAppointment(timeSlot, durationMinutes, appointments, legacyMinutes) {
  const start = toMinutes(timeSlot);
  return appointments.some((appointment) => {
    const bookedStart = toMinutes(appointment.timeSlot);
    return bookedStart !== null && start < bookedStart + (appointment.durationMinutes ?? legacyMinutes) &&
      bookedStart < start + durationMinutes;
  });
}

const pad = (n) => String(n).padStart(2, '0');

const CLINIC_OFFSET_MS = 330 * 60_000;
export const localDateString = (date) => new Date(date.getTime() + CLINIC_OFFSET_MS).toISOString().slice(0, 10);
export const dayStartUtc = (dateStr) => new Date(`${dateStr}T00:00:00.000Z`);
export const dayEndUtc = (dateStr) => new Date(dayStartUtc(dateStr).getTime() + 24 * 60 * 60 * 1000);
export const weekdayOf = (dateStr) => WEEKDAYS[dayStartUtc(dateStr).getUTCDay()];

export function appointmentSlotStart(date, timeSlot) {
  const storedDate = new Date(date);
  if (!Number.isFinite(storedDate.getTime()) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(timeSlot)) return null;
  return new Date(dayStartUtc(storedDate.toISOString().slice(0, 10)).getTime() + toMinutes(timeSlot) * 60_000 - CLINIC_OFFSET_MS);
}

/** Appointments can be booked for today and the next 6 days in India. */
export const BOOKING_WINDOW_DAYS = 7;
export const bookingDates = (now = new Date()) =>
  Array.from({ length: BOOKING_WINDOW_DAYS }, (_, i) => localDateString(new Date(now.getTime() + i * 86_400_000)));

/** Slots the doctor works on a date ("HH:MM"), booked or not, in India Standard Time. */
export function openingSlots(doctor, dateStr, now = new Date()) {
  const rule = (doctor.availability || []).find((a) => a.day === weekdayOf(dateStr));
  if (!rule || !rule.isAvailable) return [];
  const start = toMinutes(rule.startTime);
  const end = toMinutes(rule.endTime);
  const step = slotMinutes(doctor);
  if (start === null || end === null || end <= start) return [];
  const slots = [];
  for (let t = start; t + step <= end; t += step) {
    const label = `${pad(Math.floor(t / 60))}:${pad(t % 60)}`;
    if (appointmentSlotStart(dateStr, label) > now) slots.push(label);
  }
  return slots;
}

/** Slots still free: the opening slots minus `bookedSlots` (shared by online and clinic bookings). */
export const slotsForDate = (doctor, dateStr, bookedSlots = new Set(), now = new Date()) =>
  openingSlots(doctor, dateStr, now).filter((slot) => !bookedSlots.has(slot));
