// Slot generation for patient appointment booking. Everything is driven by the doctor's saved
// availability (per weekday: isAvailable, startTime, endTime) and slotDuration (minutes).
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const toMinutes = (hhmm) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const pad = (n) => String(n).padStart(2, '0');

/** 'YYYY-MM-DD' for a local calendar date. */
export const localDateString = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** Appointments store the calendar day as UTC midnight. */
export const dayStartUtc = (dateStr) => new Date(`${dateStr}T00:00:00.000Z`);
export const dayEndUtc = (dateStr) => new Date(dayStartUtc(dateStr).getTime() + 24 * 60 * 60 * 1000);
export const weekdayOf = (dateStr) => WEEKDAYS[dayStartUtc(dateStr).getUTCDay()];

/** Appointments can be booked for today and the next 6 days only. */
export const BOOKING_WINDOW_DAYS = 7;
export const bookingDates = (now = new Date()) =>
  Array.from({ length: BOOKING_WINDOW_DAYS }, (_, i) => localDateString(new Date(now.getFullYear(), now.getMonth(), now.getDate() + i)));

/** Slots the doctor works on a date ("HH:MM"), booked or not; for today, slots already started are left out. */
export function openingSlots(doctor, dateStr, now = new Date()) {
  const rule = (doctor.availability || []).find((a) => a.day === weekdayOf(dateStr));
  if (!rule || !rule.isAvailable) return [];
  const start = toMinutes(rule.startTime);
  const end = toMinutes(rule.endTime);
  const step = Number(doctor.slotDuration) > 0 ? Number(doctor.slotDuration) : 30;
  if (start === null || end === null || end <= start) return [];
  const [y, mo, d] = dateStr.split('-').map(Number);
  const slots = [];
  for (let t = start; t + step <= end; t += step) {
    const label = `${pad(Math.floor(t / 60))}:${pad(t % 60)}`;
    if (new Date(y, mo - 1, d, Math.floor(t / 60), t % 60) <= now) continue;
    slots.push(label);
  }
  return slots;
}

/** Slots still free: the opening slots minus `bookedSlots` (shared by online and clinic bookings). */
export const slotsForDate = (doctor, dateStr, bookedSlots = new Set(), now = new Date()) =>
  openingSlots(doctor, dateStr, now).filter((slot) => !bookedSlots.has(slot));
