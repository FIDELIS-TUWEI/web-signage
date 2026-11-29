import { Paths } from "expo-file-system";
import * as Network from "expo-network";
import { getDeviceUptimeSec, getMemoryInfo, isDeviceOwner, isKioskActive } from "pulse-kiosk";
import { loadIndex } from "../cache/store";
import { collectDeviceInfo } from "../device-info";
import { updateStatus } from "../update/updater";

const startedAt = Date.now();
const MB = 1024 * 1024;

let lastError: string | null = null;

/** Remember the most recent JS error so the next heartbeat reports it to the CMS. */
export function recordError(err: unknown) {
  const msg = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  lastError = `${new Date().toISOString()} ${msg}`.slice(0, 300);
}

/** Point-in-time health snapshot (no personal data). */
export async function collectTelemetry(extra: { realtime: string; lastSyncAt: number | null }) {
  const mem = getMemoryInfo();
  const cacheBytes = Object.values(loadIndex()).reduce((s, e) => s + e.bytes, 0);
  let networkType: string | null = null;
  let ip: string | null = null;
  try {
    const st = await Network.getNetworkStateAsync();
    networkType = st.type ? String(st.type) : null;
    ip = await Network.getIpAddressAsync();
  } catch {
    /* network info is best effort */
  }
  return {
    device: collectDeviceInfo(),
    telemetry: {
      uptimeSec: Math.round((Date.now() - startedAt) / 1000),
      deviceUptimeSec: getDeviceUptimeSec(),
      freeStorageMb: Paths.availableDiskSpace ? Paths.availableDiskSpace / MB : null,
      cacheMb: cacheBytes / MB,
      totalMemoryMb: mem?.totalMb ?? null,
      availMemoryMb: mem?.availMb ?? null,
      appMemoryMb: mem?.appPssMb ?? null,
      networkType,
      ip: ip && ip !== "0.0.0.0" ? ip : null,
      kioskActive: isKioskActive(),
      deviceOwner: isDeviceOwner(),
      realtime: extra.realtime,
      lastSyncAt: extra.lastSyncAt ? new Date(extra.lastSyncAt).toISOString() : null,
      lastError,
      updateStatus: updateStatus(),
    },
  };
}
