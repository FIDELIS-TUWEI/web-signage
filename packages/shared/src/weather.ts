import { z } from "zod";
import { zonedParts } from "./schedule";

/**
 * Weather for screens. Data comes from MET Norway's Locationforecast API
 * (free for commercial use under CC BY 4.0: screens must credit "MET Norway").
 * The CMS fetches and caches it server-side; screens only talk to the CMS.
 */

export const WEATHER_ATTRIBUTION = "Weather: MET Norway";

export const weatherLocationSchema = z.object({
  /** MET's terms: at most 4 decimals (~11 m), more only defeats their cache. */
  lat: z
    .number()
    .min(-90)
    .max(90)
    .transform((v) => Math.round(v * 1e4) / 1e4),
  lon: z
    .number()
    .min(-180)
    .max(180)
    .transform((v) => Math.round(v * 1e4) / 1e4),
  label: z.string().trim().min(1).max(60),
});
export type WeatherLocation = z.infer<typeof weatherLocationSchema>;

/** PUT /api/properties/:id/weather — null turns weather off for the property. */
export const setWeatherLocationSchema = z.object({ location: weatherLocationSchema.nullable() });

export interface WeatherHour {
  at: string;
  tempC: number;
  symbol: string;
}

export interface WeatherDTO {
  location: string;
  /** When MET last updated the forecast. */
  updatedAt: string;
  current: { tempC: number; symbol: string; humidity: number | null; windKmh: number | null };
  /** Property-local "today" (remaining hours included). */
  today: { minC: number; maxC: number; symbol: string } | null;
  /** The next few hours, 3 h apart. */
  hours: WeatherHour[];
  attribution: typeof WEATHER_ATTRIBUTION;
}

export interface PropertyWeatherDTO {
  location: WeatherLocation | null;
  weather: WeatherDTO | null;
}

// ── MET Norway "compact" format (only the parts we read) ────────────────────
interface MetStep {
  time: string;
  data: {
    instant: {
      details: { air_temperature?: number; relative_humidity?: number; wind_speed?: number };
    };
    next_1_hours?: { summary?: { symbol_code?: string } };
    next_6_hours?: { summary?: { symbol_code?: string } };
    next_12_hours?: { summary?: { symbol_code?: string } };
  };
}
export interface MetCompact {
  properties: { meta: { updated_at: string }; timeseries: MetStep[] };
}

const symbolOf = (s: MetStep) =>
  s.data.next_1_hours?.summary?.symbol_code ??
  s.data.next_6_hours?.summary?.symbol_code ??
  s.data.next_12_hours?.summary?.symbol_code ??
  null;

const round = (n: number) => Math.round(n);

/** Reduce a MET forecast to what a screen shows. Returns null if it has no usable data. */
export function summarizeMet(
  met: MetCompact,
  opts: { now: Date; timezone: string; label: string },
): WeatherDTO | null {
  const series = (met.properties?.timeseries ?? []).filter(
    (s) => typeof s.data?.instant?.details?.air_temperature === "number",
  );
  // The current step is the latest one that has started (MET's first step can be up to an hour old).
  const nowMs = opts.now.getTime();
  let startIdx = 0;
  for (let i = 0; i < series.length; i++) {
    if (new Date(series[i]!.time).getTime() <= nowMs) startIdx = i;
    else break;
  }
  const cur = series[startIdx];
  if (!cur) return null;
  const curSymbol = symbolOf(cur);
  if (!curSymbol) return null;

  const today = zonedParts(opts.now, opts.timezone);
  const todaySteps = series.slice(startIdx).filter((s) => {
    const p = zonedParts(new Date(s.time), opts.timezone);
    return p.year === today.year && p.month === today.month && p.day === today.day;
  });
  const temps = todaySteps.map((s) => s.data.instant.details.air_temperature!);
  // Daytime symbol for the day: the 12 h summary from the current step is MET's own "rest of day" view.
  const daySymbol = cur.data.next_12_hours?.summary?.symbol_code ?? curSymbol;

  const hours: WeatherHour[] = [];
  for (const offset of [3, 6, 9, 12]) {
    const target = nowMs + offset * 3_600_000;
    const step = series.find((s) => new Date(s.time).getTime() >= target);
    const sym = step && symbolOf(step);
    if (step && sym)
      hours.push({
        at: step.time,
        tempC: round(step.data.instant.details.air_temperature!),
        symbol: sym,
      });
  }

  const d = cur.data.instant.details;
  return {
    location: opts.label,
    updatedAt: met.properties.meta.updated_at,
    current: {
      tempC: round(d.air_temperature!),
      symbol: curSymbol,
      humidity: typeof d.relative_humidity === "number" ? round(d.relative_humidity) : null,
      windKmh: typeof d.wind_speed === "number" ? round(d.wind_speed * 3.6) : null,
    },
    today: temps.length
      ? { minC: round(Math.min(...temps)), maxC: round(Math.max(...temps)), symbol: daySymbol }
      : null,
    hours,
    attribution: WEATHER_ATTRIBUTION,
  };
}

// ── Display helpers (MET symbol codes, e.g. "partlycloudy_day", "lightrainshowers_night") ──
const BASE_LABELS: [RegExp, string, string][] = [
  // [pattern on the base code, label, icon]
  [/thunder/, "Thunderstorms", "⛈️"],
  [/^heavysleet|^sleet|^lightsleet/, "Sleet", "🌨️"],
  [/snow/, "Snow", "❄️"],
  [/^heavyrain/, "Heavy rain", "🌧️"],
  [/^lightrain/, "Light rain", "🌦️"],
  [/rain/, "Rain", "🌧️"],
  [/^fog/, "Fog", "🌫️"],
  [/^cloudy/, "Cloudy", "☁️"],
  [/^partlycloudy/, "Partly cloudy", "⛅"],
  [/^fair/, "Mostly sunny", "🌤️"],
  [/^clearsky/, "Clear", "☀️"],
];

export function weatherLabel(symbol: string): string {
  const base = symbol.replace(/_(day|night|polartwilight)$/, "");
  const hit = BASE_LABELS.find(([rx]) => rx.test(base));
  const label = hit?.[1] ?? "—";
  if (/_night$/.test(symbol) && (label === "Clear" || label === "Mostly sunny"))
    return label === "Clear" ? "Clear night" : "Mostly clear";
  return label;
}

export function weatherIcon(symbol: string): string {
  const base = symbol.replace(/_(day|night|polartwilight)$/, "");
  if (/_night$/.test(symbol) && /^(clearsky|fair)/.test(base)) return "🌙";
  if (/_night$/.test(symbol) && /^partlycloudy/.test(base)) return "☁️";
  return BASE_LABELS.find(([rx]) => rx.test(base))?.[2] ?? "🌡️";
}
