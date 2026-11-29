import { describe, expect, it } from "vitest";
import { isWithinWindow, utcToZonedLocal, zonedLocalToUtc, zonedParts } from "../src/schedule";

const NBO = "Africa/Nairobi"; // UTC+3, no DST

describe("timezone conversion", () => {
  it("converts Nairobi wall clock to UTC and back", () => {
    const d = zonedLocalToUtc("2026-12-01T18:30", NBO);
    expect(d.toISOString()).toBe("2026-12-01T15:30:00.000Z");
    expect(utcToZonedLocal(d, NBO)).toBe("2026-12-01T18:30");
  });

  it("handles DST zones", () => {
    // London switches to BST on 2026-03-29 at 01:00 UTC.
    expect(zonedLocalToUtc("2026-07-01T12:00", "Europe/London").toISOString()).toBe(
      "2026-07-01T11:00:00.000Z",
    );
    expect(zonedLocalToUtc("2026-01-15T12:00", "Europe/London").toISOString()).toBe(
      "2026-01-15T12:00:00.000Z",
    );
  });

  it("reports the local weekday, not the UTC one", () => {
    // 2026-12-06 22:30 UTC is Monday 01:30 in Nairobi.
    const p = zonedParts(new Date("2026-12-06T22:30:00Z"), NBO);
    expect(p.weekday).toBe(1);
    expect(p.hour).toBe(1);
  });
});

describe("isWithinWindow", () => {
  const at = (local: string) => zonedLocalToUtc(local, NBO);

  it("treats an empty window as always on", () => {
    expect(isWithinWindow(null, new Date(), NBO)).toBe(true);
    expect(isWithinWindow({}, new Date(), NBO)).toBe(true);
  });

  it("respects absolute from/until", () => {
    const w = {
      from: at("2026-12-01T00:00").toISOString(),
      until: at("2026-12-02T00:00").toISOString(),
    };
    expect(isWithinWindow(w, at("2026-11-30T23:59"), NBO)).toBe(false);
    expect(isWithinWindow(w, at("2026-12-01T12:00"), NBO)).toBe(true);
    expect(isWithinWindow(w, at("2026-12-02T00:00"), NBO)).toBe(false);
  });

  it("evaluates daily times in the property timezone", () => {
    const breakfast = { startTime: "06:30", endTime: "10:30" };
    expect(isWithinWindow(breakfast, at("2026-12-01T06:29"), NBO)).toBe(false);
    expect(isWithinWindow(breakfast, at("2026-12-01T06:30"), NBO)).toBe(true);
    expect(isWithinWindow(breakfast, at("2026-12-01T10:30"), NBO)).toBe(false);
  });

  it("filters by weekday", () => {
    const weekends = { days: [0, 6] };
    expect(isWithinWindow(weekends, at("2026-12-05T12:00"), NBO)).toBe(true); // Saturday
    expect(isWithinWindow(weekends, at("2026-12-07T12:00"), NBO)).toBe(false); // Monday
  });

  it("supports overnight windows that wrap past midnight", () => {
    const fridayNight = { days: [5], startTime: "22:00", endTime: "02:00" };
    expect(isWithinWindow(fridayNight, at("2026-12-04T23:00"), NBO)).toBe(true); // Fri 23:00
    expect(isWithinWindow(fridayNight, at("2026-12-05T01:30"), NBO)).toBe(true); // Sat 01:30, Friday's slot
    expect(isWithinWindow(fridayNight, at("2026-12-05T23:00"), NBO)).toBe(false); // Sat 23:00
    expect(isWithinWindow(fridayNight, at("2026-12-05T03:00"), NBO)).toBe(false);
  });
});
