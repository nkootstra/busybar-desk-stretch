const MINUTE = 60000;
const DAY = 86400000;

export function parseClock(value, fallback) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(value || ""));
  return match ? Number(match[1]) * 60 + Number(match[2]) : fallback;
}

export function localDate(now, offsetMinutes = 0) {
  return new Date(now + offsetMinutes * MINUTE);
}

export function isWorkday(date, weekends = false) {
  const day = date.getUTCDay();
  return weekends || (day !== 0 && day !== 6);
}

export function withinWorkHours(date, settings) {
  if (!isWorkday(date, settings.weekends)) return false;
  const minute = date.getUTCHours() * 60 + date.getUTCMinutes();
  const start = parseClock(settings.work_start, 9 * 60);
  const end = parseClock(settings.work_end, 17 * 60 + 30);
  return start < end && minute >= start && minute < end;
}

/** The next workday start at or after `now`; weekends are skipped unless enabled. */
export function nextWorkStart(now, settings) {
  const start = parseClock(settings.work_start, 9 * 60);
  const current = localDate(now);
  for (let days = 0; days <= 7; days++) {
    const date = new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth(), current.getUTCDate() + days));
    if (!isWorkday(date, settings.weekends)) continue;
    const candidate = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) + start * MINUTE;
    if (candidate >= now) return candidate;
  }
  return now + DAY;
}

/** Nudges only inside work hours; a due time after today's end rolls to the next workday. */
export function nextAllowedTime(now, settings) {
  if (withinWorkHours(localDate(now), settings)) return now;
  return nextWorkStart(now, settings);
}

export function intervalMinutes(settings) {
  const value = settings.interval;
  return value === "off" ? 0 : [30, 45, 60, 90].includes(Number(value)) ? Number(value) : 60;
}

export function nextBreakAt(now, settings, delayMinutes = intervalMinutes(settings)) {
  if (!delayMinutes) return null;
  return nextAllowedTime(now + delayMinutes * MINUTE, settings);
}

export function snoozeUntil(now, settings) {
  return nextAllowedTime(now + 10 * MINUTE, settings);
}

export function streakThreshold(settings) {
  const interval = intervalMinutes(settings);
  if (!interval) return 1;
  const start = parseClock(settings.work_start, 9 * 60);
  const end = parseClock(settings.work_end, 17 * 60 + 30);
  return Math.max(1, Math.ceil(((end - start) / interval) / 2));
}

export function updateStats(previous, today, minutes, threshold) {
  const sameDay = previous && previous.date === today;
  const yesterday = new Date(Date.parse(today + "T00:00:00Z") - DAY).toISOString().slice(0, 10);
  const stats = sameDay
    ? { ...previous, breaks: previous.breaks + 1, minutes: previous.minutes + minutes }
    : {
        date: today,
        breaks: 1,
        minutes,
        streak: previous ? previous.streak || 0 : 0,
        qualifiedDate: previous ? previous.qualifiedDate || "" : "",
      };

  if (stats.breaks >= threshold && stats.qualifiedDate !== today) {
    stats.streak = stats.qualifiedDate === yesterday ? (stats.streak || 0) + 1 : 1;
    stats.qualifiedDate = today;
  }
  return stats;
}

const WEEKDAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

/** The weekday of local time `at` when it is two or more days after local time `now`, otherwise "". */
export function laterWeekday(now, at) {
  return Math.floor(at / DAY) - Math.floor(now / DAY) >= 2 ? WEEKDAYS[localDate(at).getUTCDay()] : "";
}

export function formatClock(minutes) {
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  return String(hour).padStart(2, "0") + ":" + String(minute).padStart(2, "0");
}

export function parseOffset(timestamp) {
  const match = /([+-])(\d{2}):(\d{2})$/.exec(String(timestamp || ""));
  if (!match) return 0;
  const value = Number(match[2]) * 60 + Number(match[3]);
  return match[1] === "-" ? -value : value;
}
