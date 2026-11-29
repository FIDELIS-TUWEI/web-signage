import type { DeviceCommandDTO, Manifest } from "@pulse/shared";
import * as Application from "expo-application";
import { router } from "expo-router";
import {
  clearDeviceOwner,
  isDeviceOwner,
  isKioskActive,
  restartApp,
  startKiosk,
  stopKiosk,
} from "pulse-kiosk";
import { useCallback, useEffect, useRef } from "react";
import { createMMKV } from "react-native-mmkv";
import { ackCommand, sendHeartbeat, unpairSelf } from "../api";
import { clearMediaCache } from "../cache/media-cache";
import { clearContentState } from "../cache/store";
import { clearWeather } from "../weather";
import { clearDevice } from "../storage";
import type { SyncStatus } from "../use-sync";
import { createCommandProcessor } from "./commands";
import { getDiagnostics, registerActions, updateDiagnostics } from "./controller";
import { collectTelemetry, recordError } from "./telemetry";
import { OTA_CHECK_MS } from "../update/policy";
import { applyIfSafe, checkForUpdates } from "../update/updater";

const HEARTBEAT_MS = 60_000;
const kv = createMMKV({ id: "pulse-device" });

/**
 * Device-side operations that run alongside playback:
 *  - heartbeat every 60s (health in; pending commands + server version out)
 *  - remote commands, exactly once, from realtime or the heartbeat
 *  - kiosk (lock task) kept in line with the CMS setting
 *  - global JS error capture → reported in the next heartbeat
 */
export function useDeviceServices(opts: {
  manifest: Manifest | null;
  status: SyncStatus;
  refresh: () => void;
  identify: (seconds: number) => void;
}) {
  const { manifest, status, refresh, identify } = opts;
  const latest = useRef({ status, manifest });
  useEffect(() => {
    latest.current = { status, manifest };
  }, [status, manifest]);

  const wipeAndPair = useCallback(async () => {
    clearContentState();
    clearWeather();
    clearMediaCache();
    await clearDevice();
    router.replace("/pair");
  }, []);

  const processRef = useRef<((c: DeviceCommandDTO) => Promise<unknown>) | null>(null);

  const heartbeat = useCallback(async (): Promise<Record<string, unknown>> => {
    const { status: s, manifest: m } = latest.current;
    const snap = await collectTelemetry({ realtime: s.realtime, lastSyncAt: s.lastSyncAt });
    updateDiagnostics({
      telemetry: snap.telemetry,
      kioskActive: Boolean(snap.telemetry.kioskActive),
      deviceOwner: Boolean(snap.telemetry.deviceOwner),
    });
    const res = await sendHeartbeat({
      contentVersion: m?.contentVersion ?? null,
      device: snap.device,
      telemetry: snap.telemetry,
    });
    updateDiagnostics({ lastHeartbeatAt: Date.now() });
    // Server is ahead of what we play (missed event) → self-heal.
    if (m && res.contentVersion > m.contentVersion) refresh();
    for (const c of res.commands) void processRef.current?.(c);
    return snap.telemetry;
  }, [refresh]);

  // Built in an effect (never during render) and swapped when its inputs change.
  // Already-handled ids live in MMKV, so recreating it never replays a command.
  useEffect(() => {
    processRef.current = createCommandProcessor({
      loadSeen: () => JSON.parse(kv.getString("commands.seen") ?? "[]") as string[],
      saveSeen: (ids) => kv.set("commands.seen", JSON.stringify(ids)),
      ack: (id, r) => ackCommand(id, r),
      ackBefore: ["reload_app"],
      handlers: {
        refresh_content: async () => {
          refresh();
          return { requested: true };
        },
        reload_app: async () => {
          await restartApp();
        },
        clear_cache: async () => {
          clearMediaCache();
          refresh();
          return { cleared: true };
        },
        identify: async (cmd) => {
          const seconds = typeof cmd.payload?.seconds === "number" ? cmd.payload.seconds : 20;
          identify(seconds);
          return { shownForSec: seconds };
        },
        report_diagnostics: async () => ({
          ...(await heartbeat()),
          contentVersion: latest.current.manifest?.contentVersion ?? null,
        }),
        // Checks OTA + APK now; anything found is applied at the next slide boundary.
        check_app_update: async () => ({ ...(await checkForUpdates({ urgent: true })) }),
      },
    });
  }, [refresh, identify, heartbeat]);
  const processCommand = useCallback((c: DeviceCommandDTO) => processRef.current?.(c), []);

  // Heartbeat loop.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const tick = async () => {
      try {
        await heartbeat();
      } catch {
        /* offline — next tick */
      }
      if (!stopped) timer = setTimeout(() => void tick(), HEARTBEAT_MS);
    };
    void tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [heartbeat]);

  // Update checks: OTA every 30 min, APK every 6 h (throttled in the updater; a no-op on Play builds).
  useEffect(() => {
    const first = setTimeout(() => void checkForUpdates(), 30_000);
    const ota = setInterval(() => void checkForUpdates(), OTA_CHECK_MS);
    return () => {
      clearTimeout(first);
      clearInterval(ota);
    };
  }, []);

  // Kiosk follows the CMS setting (only effective when provisioned as device owner).
  const kioskWanted = manifest?.screen.settings.kioskEnabled ?? false;
  useEffect(() => {
    const owner = isDeviceOwner();
    updateDiagnostics({ deviceOwner: owner });
    if (!owner) return;
    if (kioskWanted && !isKioskActive())
      void startKiosk().then(() => updateDiagnostics({ kioskActive: true }));
    if (!kioskWanted && isKioskActive())
      void stopKiosk().then(() => updateDiagnostics({ kioskActive: false }));
  }, [kioskWanted]);

  // Global JS error capture (fatal errors still crash → native handler relaunches the app).
  useEffect(() => {
    const g = globalThis as unknown as {
      ErrorUtils?: {
        getGlobalHandler(): (e: unknown, fatal?: boolean) => void;
        setGlobalHandler(h: (e: unknown, fatal?: boolean) => void): void;
      };
    };
    const eu = g.ErrorUtils;
    if (!eu) return;
    const previous = eu.getGlobalHandler();
    eu.setGlobalHandler((e, fatal) => {
      recordError(e);
      previous(e, fatal);
    });
    return () => eu.setGlobalHandler(previous);
  }, []);

  // Actions for the maintenance menu.
  useEffect(() => {
    registerActions({
      forceSync: refresh,
      clearCache: async () => {
        clearMediaCache();
        refresh();
      },
      identify,
      setKiosk: async (on) => {
        if (on) await startKiosk();
        else await stopKiosk();
        updateDiagnostics({ kioskActive: isKioskActive() });
      },
      restart: restartApp,
      unpair: async () => {
        await unpairSelf().catch(() => undefined);
        await wipeAndPair();
      },
      releaseDeviceOwner: async () => {
        await stopKiosk();
        await clearDeviceOwner();
        updateDiagnostics({ deviceOwner: isDeviceOwner(), kioskActive: isKioskActive() });
      },
    });
    return () => registerActions(null);
  }, [refresh, identify, wipeAndPair]);

  // Keep the maintenance menu's view of the world current.
  useEffect(() => {
    updateDiagnostics({
      screenName: manifest?.screen.name ?? null,
      zoneName: manifest?.screen.zoneName ?? null,
      propertyName: manifest?.property.name ?? null,
      contentVersion: manifest?.contentVersion ?? null,
      maintenancePinHash:
        manifest?.property.maintenancePinHash ?? getDiagnostics().maintenancePinHash,
      online: status.online,
      realtime: status.realtime,
      lastSyncAt: status.lastSyncAt,
      appVersion: Application.nativeApplicationVersion ?? null,
    });
  }, [manifest, status]);

  /** Call at every slide boundary: applies a ready update if it's a safe moment. */
  const onSlideBoundary = useCallback(() => {
    const tz = latest.current.manifest?.property.timezone ?? "Africa/Nairobi";
    void applyIfSafe(new Date(), tz);
  }, []);

  return { processCommand, onSlideBoundary };
}
