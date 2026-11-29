import { describe, expect, it } from "vitest";
import { zonedLocalToUtc } from "../src/schedule";
import {
  type MetCompact,
  summarizeMet,
  weatherIcon,
  weatherLabel,
  weatherLocationSchema,
} from "../src/weather";

const TZ = "Africa/Nairobi";
const at = (local: string) => zonedLocalToUtc(local, TZ);

/** Hourly steps from 08:00 to 23:00 Nairobi time, then 3-hourly into tomorrow (as MET does). */
function fixture(): MetCompact {
  const steps: MetCompact["properties"]["timeseries"] = [];
  const push = (local: string, temp: number, symbol: string) =>
    steps.push({
      time: at(local).toISOString(),
      data: {
        instant: { details: { air_temperature: temp, relative_humidity: 61.4, wind_speed: 4.2 } },
        next_1_hours: { summary: { symbol_code: symbol } },
        next_12_hours: { summary: { symbol_code: "lightrainshowers_day" } },
      },
    });
  for (let h = 8; h <= 23; h++) {
    const t = 14 + Math.round(10 * Math.sin(((h - 8) / 15) * Math.PI)); // peaks mid-afternoon
    push(`2026-12-01T${String(h).padStart(2, "0")}:00`, t, h < 18 ? "partlycloudy_day" : "cloudy");
  }
  for (const h of [2, 5, 8]) push(`2026-12-02T0${h}:00`, 11, "clearsky_night");
  return { properties: { meta: { updated_at: "2026-12-01T05:12:00Z" }, timeseries: steps } };
}

describe("weather", () => {
  it("summarises MET data in the property's timezone", () => {
    const w = summarizeMet(fixture(), {
      now: at("2026-12-01T10:20"),
      timezone: TZ,
      label: "JKIA",
    })!;
    // Current = the step that has started (10:00), not the first one in the feed.
    expect(w.current).toEqual({ tempC: 18, symbol: "partlycloudy_day", humidity: 61, windKmh: 15 });
    // Today = remaining local hours of 1 Dec only (tomorrow's 11 °C night is excluded).
    expect(w.today).toEqual({ minC: 14, maxC: 24, symbol: "lightrainshowers_day" });
    expect(w.hours.map((h) => h.at)).toEqual(
      ["14:00", "17:00", "20:00", "23:00"].map((t) => at(`2026-12-01T${t}`).toISOString()),
    );
    expect(w.attribution).toBe("Weather: MET Norway");
  });

  it("returns null for an empty or unusable feed", () => {
    expect(
      summarizeMet(
        { properties: { meta: { updated_at: "" }, timeseries: [] } },
        { now: new Date(), timezone: TZ, label: "x" },
      ),
    ).toBeNull();
  });

  it("labels MET symbol codes for the screen", () => {
    expect(weatherLabel("clearsky_day")).toBe("Clear");
    expect(weatherLabel("clearsky_night")).toBe("Clear night");
    expect(weatherLabel("lightrainshowers_day")).toBe("Light rain");
    expect(weatherLabel("heavyrainandthunder")).toBe("Thunderstorms");
    expect(weatherLabel("partlycloudy_night")).toBe("Partly cloudy");
    expect(weatherIcon("fair_night")).toBe("🌙");
    expect(weatherIcon("partlycloudy_night")).toBe("☁️");
    expect(weatherIcon("partlycloudy_day")).toBe("⛅");
    expect(weatherIcon("rain")).toBe("🌧️");
    expect(weatherLabel("something_new")).toBe("—");
  });

  it("rounds coordinates to MET's 4-decimal limit", () => {
    expect(
      weatherLocationSchema.parse({ lat: -1.319167891, lon: 36.92777777, label: "JKIA" }),
    ).toEqual({ lat: -1.3192, lon: 36.9278, label: "JKIA" });
    expect(() => weatherLocationSchema.parse({ lat: 91, lon: 0, label: "x" })).toThrow();
  });
});
