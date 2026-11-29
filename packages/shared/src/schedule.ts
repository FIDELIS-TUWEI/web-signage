/**
 * Timezone-aware schedule evaluation shared by the API (dashboard, preview)
 * and the player (on-device scheduling with a server-time offset).
 * Uses only Intl, which Hermes on Android supports.
 */

export interface TimeWindow {
  /** 0 = Sunday … 6 = Saturday. Empty / missing = every day. */
  days?: number[] | null;
  /** "HH:mm" local to the property. null = start of day. */
  startTime?: string | null;
  /** "HH:mm" local to the property. null = end of day. If < startTime the window wraps past midnight. */
  endTime?: string | null;
  /** Absolute ISO instants bounding the window. */
  from?: string | Date | null;
  until?: string | Date | null;
}

export interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  /** 0 = Sunday */
  weekday: number;
}

const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
const formatterCache = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatterCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      weekday: "short",
    });
    formatterCache.set(timeZone, f);
  }
  return f;
}

/** Wall-clock parts of `date` in `timeZone`. */
export function zonedParts(date: Date, timeZone: string): ZonedParts {
  const out: Record<string, string> = {};
  for (const p of formatter(timeZone).formatToParts(date)) out[p.type] = p.value;
  return {
    year: Number(out.year),
    month: Number(out.month),
    day: Number(out.day),
    hour: Number(out.hour) % 24,
    minute: Number(out.minute),
    second: Number(out.second),
    weekday: WEEKDAYS[out.weekday ?? "Sun"] ?? 0,
  };
}

/** Offset (ms) of `timeZone` from UTC at instant `date`. */
function offsetMs(date: Date, timeZone: string): number {
  const p = zonedParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

const LOCAL_RX = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** "2026-12-01T18:30" interpreted in `timeZone` → UTC Date. */
export function zonedLocalToUtc(local: string, timeZone: string): Date {
  const m = LOCAL_RX.exec(local);
  if (!m) throw new Error(`Invalid local datetime "${local}"`);
  const [, y, mo, d, h, mi] = m.map(Number) as [number, number, number, number, number, number];
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  // Two passes handle DST transitions in zones that have them.
  let ts = guess - offsetMs(new Date(guess), timeZone);
  ts = guess - offsetMs(new Date(ts), timeZone);
  return new Date(ts);
}

const pad = (n: number) => String(n).padStart(2, "0");

/** UTC instant → "YYYY-MM-DDTHH:mm" wall clock in `timeZone` (for datetime-local inputs). */
export function utcToZonedLocal(date: Date | string, timeZone: string): string {
  const p = zonedParts(typeof date === "string" ? new Date(date) : date, timeZone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

function minutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

function toTime(v: string | Date | null | undefined): number | null {
  if (v == null || v === "") return null;
  const t = (typeof v === "string" ? new Date(v) : v).getTime();
  return Number.isNaN(t) ? null : t;
}

/** Whether `now` falls inside `window`, evaluated in the property timezone. null/undefined = always. */
export function isWithinWindow(
  window: TimeWindow | null | undefined,
  now: Date,
  timeZone: string,
): boolean {
  if (!window) return true;
  const t = now.getTime();
  const from = toTime(window.from);
  const until = toTime(window.until);
  if (from !== null && t < from) return false;
  if (until !== null && t >= until) return false;

  const hasDays = Array.isArray(window.days) && window.days.length > 0;
  const hasTimes = Boolean(window.startTime || window.endTime);
  if (!hasDays && !hasTimes) return true;

  const p = zonedParts(now, timeZone);
  const nowMin = p.hour * 60 + p.minute;
  const start = window.startTime ? minutes(window.startTime) : 0;
  const end = window.endTime ? minutes(window.endTime) : 24 * 60;

  if (start <= end) {
    if (hasDays && !window.days!.includes(p.weekday)) return false;
    return nowMin >= start && nowMin < end;
  }
  // Overnight window, e.g. 22:00–02:00: the early-morning part belongs to the previous day's slot.
  if (nowMin >= start) return !hasDays || window.days!.includes(p.weekday);
  if (nowMin < end) return !hasDays || window.days!.includes((p.weekday + 6) % 7);
  return false;
}
