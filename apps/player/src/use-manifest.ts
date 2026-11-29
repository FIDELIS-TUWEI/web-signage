import type { Manifest } from "@pulse/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { fetchManifest, isRevoked } from "./api";
import { SYNC_INTERVAL_MS } from "./config";
import { backoffMs } from "./sync";

export interface ManifestState {
  manifest: Manifest | null;
  lastSyncAt: Date | null;
  error: string | null;
  revoked: boolean;
}

/**
 * Keeps the screen's manifest fresh: on start, when the app returns to the
 * foreground, and every 60s (conditional GET). Network failures retry with
 * backoff while the current content keeps playing.
 * Phase 4 adds realtime push, an on-disk cache and media pre-download.
 */
export function useManifest(): ManifestState & { refresh: () => void } {
  const [state, setState] = useState<ManifestState>({
    manifest: null,
    lastSyncAt: null,
    error: null,
    revoked: false,
  });
  const etag = useRef<string | null>(null);
  const failures = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inflight = useRef<AbortController | null>(null);

  const sync = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    inflight.current?.abort();
    const ctrl = new AbortController();
    inflight.current = ctrl;
    let nextIn = SYNC_INTERVAL_MS;
    try {
      const res = await fetchManifest(etag.current, ctrl.signal);
      failures.current = 0;
      if (res.status === "updated") {
        etag.current = res.etag;
        setState({ manifest: res.manifest, lastSyncAt: new Date(), error: null, revoked: false });
      } else {
        setState((s) => ({ ...s, lastSyncAt: new Date(), error: null }));
      }
    } catch (err) {
      if (ctrl.signal.aborted) return;
      if (isRevoked(err)) {
        setState((s) => ({ ...s, revoked: true }));
        return;
      }
      nextIn = backoffMs(failures.current++);
      setState((s) => ({ ...s, error: err instanceof Error ? err.message : "Sync failed" }));
    }
    timer.current = setTimeout(() => void sync(), nextIn);
  }, []);

  useEffect(() => {
    void sync();
    const sub = AppState.addEventListener("change", (s) => s === "active" && void sync());
    return () => {
      sub.remove();
      if (timer.current) clearTimeout(timer.current);
      inflight.current?.abort();
    };
  }, [sync]);

  return { ...state, refresh: () => void sync() };
}
