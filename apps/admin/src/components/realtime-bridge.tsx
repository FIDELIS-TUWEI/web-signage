"use client";

import { REALTIME_EVENTS, type RealtimeTokenDTO } from "@pulse/shared";
import { useQueryClient } from "@tanstack/react-query";
import type { TokenRequest } from "ably";
import { useEffect } from "react";
import { useSession } from "@/lib/session-context";

async function fetchToken(): Promise<RealtimeTokenDTO | null> {
  const res = await fetch("/api/realtime/admin-token", { credentials: "same-origin" });
  if (!res.ok) return null;
  const body = (await res.json()) as RealtimeTokenDTO | { enabled: false };
  return "tokenRequest" in body ? body : null; // not configured → rely on polling
}

/**
 * Live CMS updates: when a screen syncs or content is published (by anyone),
 * refresh the affected views. Ably is loaded lazily and only when configured.
 */
export function RealtimeBridge() {
  const { property, can } = useSession();
  const qc = useQueryClient();
  const pid = property?.id;
  const enabled = can("screen:read");

  useEffect(() => {
    if (!pid || !enabled) return;
    let closed = false;
    let close: (() => void) | undefined;
    void (async () => {
      const first = await fetchToken().catch(() => null);
      if (!first || closed) return;
      const Ably = await import("ably");
      if (closed) return;
      const client = new Ably.Realtime({
        authCallback: (_p, cb) => {
          fetchToken()
            .then((t) =>
              t ? cb(null, t.tokenRequest as unknown as TokenRequest) : cb("unavailable", null),
            )
            .catch(() => cb("unavailable", null));
        },
      });
      const channel = client.channels.get(`admin:property:${pid}`);
      void channel.subscribe((msg) => {
        void qc.invalidateQueries({ queryKey: ["screens", pid] });
        void qc.invalidateQueries({ queryKey: ["dashboard", pid] });
        if (msg.name === REALTIME_EVENTS.contentUpdated) {
          void qc.invalidateQueries({ queryKey: ["preview", pid] });
          void qc.invalidateQueries({ queryKey: ["audit", "recent", pid] });
        }
      });
      close = () => client.close();
    })();
    return () => {
      closed = true;
      close?.();
    };
  }, [pid, enabled, qc]);

  return null;
}
