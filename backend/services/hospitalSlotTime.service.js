const formatterCache = new Map();
const offsetCache = new Map();
const MINUTE_MS = 60_000;

const formatterFor = (timeZone) => {
  if (!formatterCache.has(timeZone)) formatterCache.set(timeZone, new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }));
  return formatterCache.get(timeZone);
};

export const getHospitalLocalParts = (instant, timeZone) => {
  const milliseconds = instant instanceof Date ? instant.getTime() : Number(instant);
  const parts = Object.fromEntries(formatterFor(timeZone).formatToParts(new Date(milliseconds)).map(({ type, value }) => [type, value]));
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  const time = `${parts.hour}:${parts.minute}`;
  const localAsUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
  const instantRoundedToSecond = Math.floor(milliseconds / 1000) * 1000;
  const offsetMinutes = Math.round((localAsUtc - instantRoundedToSecond) / MINUTE_MS);
  return { date, time, minuteOfDay: Number(parts.hour) * 60 + Number(parts.minute), offsetMinutes };
};

const offsetsForDate = (date, timeZone) => {
  const cacheKey = `${date}|${timeZone}`;
  if (offsetCache.has(cacheKey)) return offsetCache.get(cacheKey);
  const [year, month, day] = date.split('-').map(Number);
  const localNoonAsUtc = Date.UTC(year, month - 1, day, 12);
  const offsets = new Set();
  // Sampling around the target date captures both sides of DST transitions.
  for (let deltaHours = -48; deltaHours <= 48; deltaHours += 3) {
    const probe = new Date(localNoonAsUtc + deltaHours * 60 * MINUTE_MS);
    offsets.add(getHospitalLocalParts(probe, timeZone).offsetMinutes);
  }
  const result = [...offsets];
  offsetCache.set(cacheKey, result);
  return result;
};

export const resolveHospitalLocalTime = (date, time, timeZone) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return [];
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const localAsUtc = Date.UTC(year, month - 1, day, hour, minute);
  const candidates = offsetsForDate(date, timeZone).map((offsetMinutes) => {
    const epochMilliseconds = localAsUtc - offsetMinutes * MINUTE_MS;
    return { epochMilliseconds, ...getHospitalLocalParts(epochMilliseconds, timeZone) };
  }).filter((candidate) => candidate.date === date && candidate.time === time);
  return [...new Map(candidates.map((candidate) => [candidate.epochMilliseconds, candidate])).values()]
    .sort((left, right) => left.epochMilliseconds - right.epochMilliseconds);
};

const timeFromMinute = (minute) => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
const offsetLabel = (offsetMinutes) => {
  const sign = offsetMinutes < 0 ? '-' : '+';
  const absolute = Math.abs(offsetMinutes);
  return `UTC${sign}${String(Math.floor(absolute / 60)).padStart(2, '0')}:${String(absolute % 60).padStart(2, '0')}`;
};

export const generateHospitalLocalSlots = ({ date, timeZone, opdIntervals, slotIntervalMinutes, durationMinutes }) => {
  if (!Number.isInteger(slotIntervalMinutes) || slotIntervalMinutes < 1 || !Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes % slotIntervalMinutes !== 0) return [];
  const slots = [];
  for (const interval of opdIntervals || []) {
    const [startHour, startMinute] = interval.start.split(':').map(Number);
    const [endHour, endMinute] = interval.end.split(':').map(Number);
    const openMinute = startHour * 60 + startMinute;
    const closeMinute = endHour * 60 + endMinute;
    for (let wallStart = openMinute; wallStart + durationMinutes <= closeMinute; wallStart += slotIntervalMinutes) {
      const start = timeFromMinute(wallStart);
      for (const candidate of resolveHospitalLocalTime(date, start, timeZone)) {
        const inventoryKeys = [];
        let valid = true;
        for (let elapsed = 0; elapsed < durationMinutes; elapsed += slotIntervalMinutes) {
          const instant = candidate.epochMilliseconds + elapsed * MINUTE_MS;
          const local = getHospitalLocalParts(instant, timeZone);
          if (local.date !== date || local.minuteOfDay < openMinute || local.minuteOfDay + slotIntervalMinutes > closeMinute) { valid = false; break; }
          inventoryKeys.push({ slotStart: local.time, offsetMinutes: local.offsetMinutes });
        }
        const localEnd = getHospitalLocalParts(candidate.epochMilliseconds + durationMinutes * MINUTE_MS, timeZone);
        if (localEnd.date !== date || localEnd.minuteOfDay < openMinute || localEnd.minuteOfDay > closeMinute) valid = false;
        if (!valid) continue;
        slots.push({
          start, end: localEnd.time, startAt: new Date(candidate.epochMilliseconds).toISOString(),
          offsetMinutes: candidate.offsetMinutes, offsetLabel: offsetLabel(candidate.offsetMinutes),
          slotId: `${start}@${candidate.offsetMinutes}`, inventoryKeys,
        });
      }
    }
  }
  return slots.sort((left, right) => left.startAt.localeCompare(right.startAt));
};
