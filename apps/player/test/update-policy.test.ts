import { zonedLocalToUtc } from "@pulse/shared";
import {
  inMaintenanceWindow,
  APK_CHECK_MS,
  parseVersionCode,
  shouldApplyOta,
  shouldCheckApk,
  shouldInstallApk,
} from "../src/update/policy";

const TZ = "Africa/Nairobi";
const at = (local: string) => zonedLocalToUtc(local, TZ);

describe("update policy", () => {
  it("applies OTA overnight in property time, or immediately when urgent", () => {
    expect(inMaintenanceWindow(at("2026-12-01T02:30"), TZ)).toBe(true);
    expect(inMaintenanceWindow(at("2026-12-01T05:00"), TZ)).toBe(false);
    expect(shouldApplyOta({ now: at("2026-12-01T14:00"), timezone: TZ, urgent: false })).toBe(
      false,
    );
    expect(shouldApplyOta({ now: at("2026-12-01T14:00"), timezone: TZ, urgent: true })).toBe(true);
    expect(shouldApplyOta({ now: at("2026-12-01T03:00"), timezone: TZ, urgent: false })).toBe(true);
  });

  it("never pops an install prompt on an unattended screen without device owner", () => {
    expect(
      shouldInstallApk({
        now: at("2026-12-01T03:00"),
        timezone: TZ,
        urgent: false,
        deviceOwner: false,
      }),
    ).toBe(false);
    expect(
      shouldInstallApk({
        now: at("2026-12-01T14:00"),
        timezone: TZ,
        urgent: true,
        deviceOwner: false,
      }),
    ).toBe(true);
    expect(
      shouldInstallApk({
        now: at("2026-12-01T03:00"),
        timezone: TZ,
        urgent: false,
        deviceOwner: true,
      }),
    ).toBe(true);
    expect(
      shouldInstallApk({
        now: at("2026-12-01T14:00"),
        timezone: TZ,
        urgent: false,
        deviceOwner: true,
      }),
    ).toBe(false);
  });

  it("parses native build numbers defensively", () => {
    expect(parseVersionCode("12")).toBe(12);
    expect(parseVersionCode(null)).toBe(0);
    expect(parseVersionCode("abc")).toBe(0);
  });

  it("asks the CMS for a new APK at most every 6 hours unless asked to", () => {
    const t0 = 1_000_000;
    expect(shouldCheckApk(null, t0, false)).toBe(true);
    expect(shouldCheckApk(t0, t0 + 30 * 60_000, false)).toBe(false);
    expect(shouldCheckApk(t0, t0 + APK_CHECK_MS, false)).toBe(true);
    expect(shouldCheckApk(t0, t0 + 60_000, true)).toBe(true);
  });
});
