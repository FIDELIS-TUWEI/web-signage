import { zonedParts } from "@pulse/shared";

/** Quiet hours (property time) when updates may restart the player unprompted. */
export const MAINTENANCE_WINDOW = { startHour: 1, endHour: 5 } as const;

export function inMaintenanceWindow(now: Date, timezone: string, w = MAINTENANCE_WINDOW): boolean {
  const h = zonedParts(now, timezone).hour;
  return h >= w.startHour && h < w.endHour;
}

export interface ApplyContext {
  now: Date;
  timezone: string;
  /** Admin pressed "Check update" / mandatory release. */
  urgent: boolean;
}

/** OTA (JS) updates: reload at a slide boundary overnight, or right away when urgent. */
export function shouldApplyOta(c: ApplyContext): boolean {
  return c.urgent || inMaintenanceWindow(c.now, c.timezone);
}

/**
 * APK updates: silent on device-owner screens (overnight unless urgent).
 * Without device owner Android shows an "Install?" prompt — never pop that
 * on an unattended lobby screen unless someone explicitly asked for it.
 */
export function shouldInstallApk(c: ApplyContext & { deviceOwner: boolean }): boolean {
  if (!c.deviceOwner) return c.urgent;
  return c.urgent || inMaintenanceWindow(c.now, c.timezone);
}

/** Don't retry a failed/ignored install more often than this. */
export const APK_RETRY_MS = 6 * 3_600_000;

export function parseVersionCode(v: string | number | null | undefined): number {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}
