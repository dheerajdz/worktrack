/**
 * All timestamps are stored as UTC ISO-8601 strings. Everything that a human
 * reads is rendered in the configured timezone (Asia/Kolkata by default).
 */
export const TIME_ZONE = process.env.APP_TIMEZONE?.trim() || "Asia/Kolkata";

/** Asia/Kolkata has no daylight saving time, so a fixed offset is exact. */
const IST_OFFSET_MINUTES = 330;

const dateKeyFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const timeFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});

const dayMonthFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE,
  day: "2-digit",
  month: "short",
});

const fullDateFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE,
  day: "2-digit",
  month: "short",
  year: "numeric",
});

const monthFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE,
  month: "long",
  year: "numeric",
});

export function toDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function toIso(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string") {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }
  return null;
}

/** `YYYY-MM-DD` for the given instant in the configured timezone. */
export function dateKeyOf(value: Date | string): string {
  return dateKeyFormatter.format(toDate(value) ?? new Date());
}

/** Current `YYYY-MM-DD` in the configured timezone. */
export function todayKey(): string {
  return dateKeyOf(new Date());
}

/** `YYYY-MM` for the given instant in the configured timezone. */
export function monthKeyOf(value: Date | string): string {
  return dateKeyOf(value).slice(0, 7);
}

export function currentMonthKey(): string {
  return monthKeyOf(new Date());
}

export function formatTime(value: Date | string | null | undefined): string {
  const date = toDate(value);
  return date ? timeFormatter.format(date).toUpperCase() : "—";
}

export function formatDateTime(value: Date | string | null | undefined): string {
  const date = toDate(value);
  if (!date) return "—";
  return `${dayMonthFormatter.format(date)}, ${timeFormatter
    .format(date)
    .toUpperCase()}`;
}

export function formatDateLabel(dateKey: string): string {
  const date = istStartOfDay(dateKey);
  return date ? fullDateFormatter.format(date) : dateKey;
}

export function formatMonthLabel(monthKey: string): string {
  const date = istStartOfDay(`${monthKey}-01`);
  return date ? monthFormatter.format(date) : monthKey;
}

/** IST midnight for a `YYYY-MM-DD` key, returned as a UTC instant. */
export function istStartOfDay(dateKey: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return null;
  const [, y, m, d] = match;
  const utc = Date.UTC(Number(y), Number(m) - 1, Number(d));
  return new Date(utc - IST_OFFSET_MINUTES * 60_000);
}

export function dayBounds(dateKey: string): { start: Date; end: Date } {
  const start = istStartOfDay(dateKey) ?? new Date();
  return { start, end: new Date(start.getTime() + 24 * 60 * 60_000) };
}

/**
 * `start` is inclusive (IST midnight of the 1st), `end` is exclusive (IST
 * midnight of the 1st of the following month).
 */
export function monthBounds(monthKey: string): {
  start: Date;
  end: Date;
  days: string[];
} {
  const [y, m] = monthKey.split("-").map(Number);
  const first = `${monthKey}-01`;
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const days: string[] = [];
  for (let day = 1; day <= lastDay; day += 1) {
    days.push(`${monthKey}-${String(day).padStart(2, "0")}`);
  }
  const start = istStartOfDay(first) ?? new Date();
  return {
    start,
    end: new Date(
      (istStartOfDay(days[days.length - 1]) ?? start).getTime() +
        24 * 60 * 60_000,
    ),
    days,
  };
}

export function addDays(dateKey: string, delta: number): string {
  const base = istStartOfDay(dateKey);
  if (!base) return dateKey;
  return dateKeyOf(new Date(base.getTime() + delta * 24 * 60 * 60_000));
}

/** Minutes since midnight in the configured timezone. */
export function minutesOfDay(value: Date | string): number {
  const date = toDate(value);
  if (!date) return 0;
  const parts = timeFormatter.formatToParts(date);
  const hour = parts.find((p) => p.type === "hour")?.value ?? "0";
  const minute = parts.find((p) => p.type === "minute")?.value ?? "0";
  const isPm = parts.some((p) => p.type === "dayPeriod" && /pm/i.test(p.value));
  let hours = Number(hour) % 12;
  if (isPm) hours += 12;
  return hours * 60 + Number(minute);
}

/** `"09:30"` → 570. Returns null for malformed input. */
export function parseClock(value: string | null | undefined): number | null {
  if (!value) return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

export function clockLabel(minutes: number): string {
  const normalized = ((minutes % 1440) + 1440) % 1440;
  const hours24 = Math.floor(normalized / 60);
  const mins = normalized % 60;
  const suffix = hours24 >= 12 ? "PM" : "AM";
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${String(hours12).padStart(2, "0")}:${String(mins).padStart(
    2,
    "0",
  )} ${suffix}`;
}

export function isWithinWorkingHours(
  value: Date | string,
  start: string,
  end: string,
): boolean {
  const startMinutes = parseClock(start);
  const endMinutes = parseClock(end);
  if (startMinutes === null || endMinutes === null) return true;
  const nowMinutes = minutesOfDay(value);
  if (startMinutes === endMinutes) return true;
  if (startMinutes < endMinutes) {
    return nowMinutes >= startMinutes && nowMinutes < endMinutes;
  }
  // Overnight window, e.g. 22:00 → 06:00.
  return nowMinutes >= startMinutes || nowMinutes < endMinutes;
}

/** The next instant at which the working window opens (today or tomorrow). */
export function nextWorkingStart(
  value: Date,
  start: string,
  end: string,
): Date {
  const startMinutes = parseClock(start) ?? 0;
  if (isWithinWorkingHours(value, start, end)) return value;
  const base = istStartOfDay(dateKeyOf(value)) ?? value;
  const todaysStart = new Date(base.getTime() + startMinutes * 60_000);
  return todaysStart.getTime() > value.getTime()
    ? todaysStart
    : new Date(todaysStart.getTime() + 24 * 60 * 60_000);
}

/**
 * "Halves" check-in mode: two check-ins per working day — one in the first
 * half (25% into working hours) and one in the second half (75% in).
 * Returns the next such moment strictly after `value`.
 */
export function nextHalfCheckin(value: Date, start: string, end: string): Date {
  const startMinutes = parseClock(start) ?? 9 * 60;
  const endMinutes = parseClock(end) ?? 18 * 60;
  const span = Math.max(endMinutes - startMinutes, 60);
  const halves = [
    startMinutes + Math.round(span / 4),
    startMinutes + Math.round((span * 3) / 4),
  ];
  const today = istStartOfDay(dateKeyOf(value)) ?? value;
  for (const minutes of halves) {
    const candidate = new Date(today.getTime() + minutes * 60_000);
    if (candidate.getTime() > value.getTime()) return candidate;
  }
  return new Date(
    today.getTime() + 24 * 60 * 60_000 + halves[0] * 60_000,
  );
}

export function minutesBetween(
  start: Date | string | null | undefined,
  end: Date | string | null | undefined,
): number {
  const a = toDate(start);
  const b = toDate(end);
  if (!a || !b) return 0;
  return Math.max(0, Math.round((b.getTime() - a.getTime()) / 60_000));
}

export function workedMinutes(input: {
  loginAt: Date | string;
  logoutAt?: Date | string | null;
  breakSeconds: number;
  now?: Date;
}): number {
  const end = input.logoutAt ?? input.now ?? new Date();
  const total = minutesBetween(input.loginAt, end);
  return Math.max(0, total - Math.round((input.breakSeconds ?? 0) / 60));
}

export function formatDuration(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || Number.isNaN(minutes)) {
    return "—";
  }
  const total = Math.max(0, Math.round(minutes));
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  if (hours === 0) return `${mins}m`;
  return `${hours}h ${String(mins).padStart(2, "0")}m`;
}

export function isoNow(): string {
  return new Date().toISOString();
}

export function addMinutes(value: Date, minutes: number): Date {
  return new Date(value.getTime() + minutes * 60_000);
}

export function startOfMonthKey(monthKey: string): string {
  return `${monthKey}-01`;
}
