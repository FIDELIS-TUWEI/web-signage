import * as Application from "expo-application";
import Constants from "expo-constants";
import { Directory, File, Paths } from "expo-file-system";
import * as Updates from "expo-updates";
import {
  canSelfUpdate,
  getLastInstallStatus,
  installApk,
  isDeviceOwner,
  sha256File,
} from "pulse-kiosk";
import { getLatestRelease } from "../api";
import {
  APK_RETRY_MS,
  parseVersionCode,
  shouldApplyOta,
  shouldCheckApk,
  shouldInstallApk,
} from "./policy";

/**
 * Two update layers:
 *  1. OTA (EAS Update): JS/UI changes. Downloaded in the background, applied
 *     with a reload at a slide boundary overnight (or immediately on request).
 *  2. APK self-update (sideload builds only): native changes. Verified by
 *     SHA-256, installed silently on device-owner screens.
 */
type Pending =
  | {
      kind: "apk";
      uri: string;
      versionName: string;
      versionCode: number;
      mandatory: boolean;
      attemptedAt: number | null;
    }
  | { kind: "ota" };

const dir = new Directory(Paths.cache, "updates");
let pending: Pending | null = null;
let urgent = false;
let status: string | null = null;
let checking: Promise<UpdateCheckResult> | null = null;
let lastApkCheckAt: number | null = null;

export interface UpdateCheckResult {
  ota: "disabled" | "none" | "ready" | "error";
  apk: "disabled" | "none" | "ready" | "error";
  apkVersion?: string;
  error?: string;
}

const selfUpdateEnabled = () =>
  canSelfUpdate() &&
  (Constants.expoConfig?.extra as { selfUpdate?: boolean } | undefined)?.selfUpdate !== false;

export function currentVersionCode(): number {
  return parseVersionCode(Application.nativeBuildVersion);
}

/** Short status for the heartbeat / CMS. */
export function updateStatus(): string | null {
  const native = getLastInstallStatus();
  return (
    [status, native && pending?.kind === "apk" ? `install:${native}` : null]
      .filter(Boolean)
      .join(" · ") || null
  );
}

async function checkApk(): Promise<UpdateCheckResult["apk"]> {
  if (!selfUpdateEnabled()) return "disabled";
  const latest = await getLatestRelease(currentVersionCode());
  if (!latest.available) return "none";
  if (pending?.kind === "apk" && pending.versionCode === latest.versionCode) return "ready";

  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  // Remove older downloads.
  for (const entry of dir.list())
    if (entry instanceof File && !entry.name.startsWith(`${latest.versionCode}.`)) entry.delete();

  const target = new File(dir, `${latest.versionCode}.apk`);
  if (!target.exists || target.size !== latest.bytes) {
    if (target.exists) target.delete();
    status = `apk:${latest.versionName} downloading`;
    await File.downloadFileAsync(latest.url, target, { idempotent: true });
  }
  if (target.size !== latest.bytes || (await sha256File(target.uri)) !== latest.sha256) {
    target.delete();
    throw new Error("APK checksum mismatch — discarded");
  }
  pending = {
    kind: "apk",
    uri: target.uri,
    versionName: latest.versionName,
    versionCode: latest.versionCode,
    mandatory: latest.mandatory,
    attemptedAt: null,
  };
  status = `apk:${latest.versionName} ready${latest.mandatory ? " (mandatory)" : ""}`;
  return "ready";
}

async function checkOta(): Promise<UpdateCheckResult["ota"]> {
  if (!Updates.isEnabled) return "disabled";
  const r = await Updates.checkForUpdateAsync();
  if (!r.isAvailable) return "none";
  await Updates.fetchUpdateAsync();
  if (!pending) pending = { kind: "ota" };
  if (!status?.startsWith("apk:")) status = "ota:ready";
  return "ready";
}

/**
 * Check for updates. OTA every round (30 min); the APK at most every 6 h.
 * `urgent` (the CMS "Check update" command) checks both now and applies a
 * found update at the very next slide boundary.
 */
export function checkForUpdates(opts: { urgent?: boolean } = {}): Promise<UpdateCheckResult> {
  if (opts.urgent) urgent = true;
  checking ??= (async () => {
    const result: UpdateCheckResult = { ota: "none", apk: "none" };
    if (shouldCheckApk(lastApkCheckAt, Date.now(), urgent)) {
      try {
        result.apk = await checkApk();
        lastApkCheckAt = Date.now();
      } catch (err) {
        result.apk = "error";
        result.error = err instanceof Error ? err.message : String(err);
        status = `apk:error ${result.error}`.slice(0, 120);
      }
    } else if (pending?.kind === "apk") {
      result.apk = "ready";
    }
    if (pending?.kind === "apk") result.apkVersion = pending.versionName;
    try {
      result.ota = await checkOta();
    } catch (err) {
      result.ota = "error";
      result.error ??= err instanceof Error ? err.message : String(err);
    }
    // Nothing to apply: don't let a stale "urgent" make a later routine update restart mid-day.
    if (!pending) urgent = false;
    return result;
  })().finally(() => {
    checking = null;
  });
  return checking;
}

/** Called at every slide boundary: apply a ready update if this is a safe moment. */
export async function applyIfSafe(now: Date, timezone: string): Promise<void> {
  if (!pending) return;
  if (pending.kind === "apk") {
    const p = pending;
    if (p.attemptedAt && Date.now() - p.attemptedAt < APK_RETRY_MS && !urgent) return;
    if (
      !shouldInstallApk({
        now,
        timezone,
        urgent: urgent || p.mandatory,
        deviceOwner: isDeviceOwner(),
      })
    )
      return;
    p.attemptedAt = Date.now();
    urgent = false;
    status = `apk:${p.versionName} installing`;
    try {
      await installApk(p.uri); // success → app is replaced and relaunched
    } catch (err) {
      status = `apk:install failed ${err instanceof Error ? err.message : ""}`.slice(0, 120);
    }
    return;
  }
  if (!shouldApplyOta({ now, timezone, urgent })) return;
  status = "ota:applying";
  await Updates.reloadAsync();
}
