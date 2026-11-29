import type { DeviceCommandDTO, Manifest } from "@pulse/shared";
import * as Network from "expo-network";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { fetchManifest, isRevoked } from "./api";
import { cleanup, downloadMissing, localize } from "./cache/media-cache";
import { signalDelayMs } from "./cache/plan";
import { loadCachedManifest, markSynced, saveManifest } from "./cache/store";
import { SYNC_INTERVAL_MS } from "./config";
import { type RealtimeState, startRealtime } from "./realtime";
import { backoffMs } from "./sync";

const manifestKey = (m: Manifest) => `${m.contentVersion}:${m.generatedAt}`;

/** First-ever content may wait this long for media; later updates wait less (the old content keeps playing meanwhile). */
const FIRST_LOAD_MEDIA_BUDGET_MS = 120_000;
const UPDATE_MEDIA_BUDGET_MS = 45_000;

export interface SyncStatus {
  online: boolean;
  realtime: RealtimeState;
  lastSyncAt: number | null;
  contentVersion: number | null;
  error: string | null;
  fromCache: boolean;
}

/**
 * Self-healing content sync. Triggers:
 *   - realtime `content.updated` / `screen.updated` (≈ instant)
 *   - Ably reconnect, network regained, app foregrounded
 *   - every 60s as a fallback
 * Each sync is a conditional GET (304 when nothing changed). New manifests are
 * persisted, their media downloaded in the background, and only then handed
 * to the player — which swaps at the next slide boundary.
 */
export function useSync(opts: { onCommand?: (cmd: DeviceCommandDTO) => void } = {}) {
  const onCommand = useRef(opts.onCommand);
  useEffect(() => {
    onCommand.current = opts.onCommand;
  });
  const cached = useRef(loadCachedManifest());
  const [manifest, setManifest] = useState<Manifest | null>(() =>
    cached.current ? localize(cached.current.manifest) : null,
  );
  const [revoked, setRevoked] = useState(false);
  const [status, setStatus] = useState<SyncStatus>(() => ({
    online: true,
    realtime: "off",
    lastSyncAt: cached.current?.syncedAt ?? null,
    contentVersion: cached.current?.manifest.contentVersion ?? null,
    error: null,
    fromCache: Boolean(cached.current),
  }));

  const etag = useRef<string | null>(cached.current?.etag ?? null);
  /** Which saved manifest is on screen, so a 304 can still hand over one that was saved but never shown. */
  const shown = useRef<string | null>(cached.current ? manifestKey(cached.current.manifest) : null);
  const hasContent = useRef(Boolean(cached.current));
  const running = useRef(false);
  const again = useRef(false);
  const failures = useRef(0);
  const fallback = useRef<ReturnType<typeof setTimeout> | null>(null);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  const sync = useCallback(async (): Promise<void> => {
    // One sync at a time; a signal during a sync schedules exactly one more.
    if (running.current) {
      again.current = true;
      return;
    }
    running.current = true;
    if (fallback.current) clearTimeout(fallback.current);
    let next = SYNC_INTERVAL_MS;
    try {
      const res = await fetchManifest(etag.current);
      failures.current = 0;
      if (res.status === "updated") {
        etag.current = res.etag;
        saveManifest(res.manifest, res.etag);
        const budget = hasContent.current ? UPDATE_MEDIA_BUDGET_MS : FIRST_LOAD_MEDIA_BUDGET_MS;
        const report = await downloadMissing(res.manifest, Date.now() + budget);
        setManifest(localize(res.manifest));
        shown.current = manifestKey(res.manifest);
        hasContent.current = true;
        cleanup(res.manifest);
        // Still missing files (slow link)? Keep fetching them, then re-localize.
        if (report.remaining || report.failed) next = Math.min(next, 15_000);
        setStatus((s) => ({
          ...s,
          online: true,
          lastSyncAt: Date.now(),
          contentVersion: res.manifest.contentVersion,
          error: null,
          fromCache: false,
        }));
      } else {
        markSynced();
        setStatus((s) => ({ ...s, online: true, lastSyncAt: Date.now(), error: null }));
        // Retry media that couldn't be fetched before.
        const current = loadCachedManifest()?.manifest;
        if (current) {
          const report = await downloadMissing(current, Date.now() + UPDATE_MEDIA_BUDGET_MS);
          if (report.downloaded || shown.current !== manifestKey(current)) {
            setManifest(localize(current));
            shown.current = manifestKey(current);
          }
        }
      }
    } catch (err) {
      if (isRevoked(err)) {
        setRevoked(true);
        running.current = false;
        return;
      }
      next = backoffMs(failures.current++, 2_000, SYNC_INTERVAL_MS);
      setStatus((s) => ({
        ...s,
        online: false,
        error: err instanceof Error ? err.message : "Sync failed",
      }));
    } finally {
      running.current = false;
    }
    if (again.current) {
      again.current = false;
      void sync();
      return;
    }
    fallback.current = setTimeout(() => void sync(), next);
  }, []);

  /** Coalesce bursts of signals (e.g. publish + forex save) into one sync, with jitter. */
  const signal = useCallback(() => {
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => void sync(), signalDelayMs());
  }, [sync]);

  useEffect(() => {
    void sync();
    const stopRealtime = startRealtime(
      () => signal(),
      (realtime) => setStatus((s) => ({ ...s, realtime })),
      (cmd) => onCommand.current?.(cmd),
    );
    const app = AppState.addEventListener("change", (s) => s === "active" && signal());
    const net = Network.addNetworkStateListener((st) => {
      setStatus((s) => ({ ...s, online: Boolean(st.isInternetReachable ?? st.isConnected) }));
      if (st.isConnected && st.isInternetReachable !== false) signal();
    });
    return () => {
      stopRealtime();
      app.remove();
      net.remove();
      if (fallback.current) clearTimeout(fallback.current);
      if (debounce.current) clearTimeout(debounce.current);
    };
  }, [sync, signal]);

  return { manifest, revoked, status, refresh: signal };
}
