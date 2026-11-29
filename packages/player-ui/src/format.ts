const cache = new Map<string, Intl.DateTimeFormat>();

function fmt(timeZone: string, opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${timeZone}|${JSON.stringify(opts)}`;
  let f = cache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat("en-GB", { timeZone, ...opts });
    cache.set(key, f);
  }
  return f;
}

const toDate = (d: Date | string) => (typeof d === "string" ? new Date(d) : d);

/** "18:30" */
export const formatTime = (d: Date | string, tz: string) =>
  fmt(tz, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(toDate(d));

/** "Tuesday 1 December" */
export const formatLongDate = (d: Date | string, tz: string) =>
  fmt(tz, { weekday: "long", day: "numeric", month: "long" }).format(toDate(d));

/** "Tue 1 Dec" */
export const formatShortDate = (d: Date | string, tz: string) =>
  fmt(tz, { weekday: "short", day: "numeric", month: "short" }).format(toDate(d));

/** "31 Dec 2026" */
export const formatDate = (d: Date | string, tz: string) =>
  fmt(tz, { day: "numeric", month: "short", year: "numeric" }).format(toDate(d));

/** Rates are shown with 2 decimals and thousands separators. */
export const formatRate = (n: number) =>
  n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: n < 1 ? 4 : 2 });

export function sameLocalDay(a: Date | string, b: Date | string, tz: string) {
  const f = fmt(tz, { year: "numeric", month: "2-digit", day: "2-digit" });
  return f.format(toDate(a)) === f.format(toDate(b));
}
