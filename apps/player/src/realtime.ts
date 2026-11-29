import { type DeviceCommandDTO, REALTIME_EVENTS, type RealtimeTokenDTO } from "@pulse/shared";
import * as Ably from "ably";
import { API_URL } from "./config";
import { getDeviceToken } from "./storage";

export type RealtimeSignal = "content" | "screen" | "revoked" | "reconnected";
export type RealtimeState = "off" | "connecting" | "connected" | "disconnected";

/** Re-check whether realtime has been enabled on the server this often while it's off. */
const UNCONFIGURED_RETRY_MS = 10 * 60_000;

async function fetchToken(): Promise<RealtimeTokenDTO | "unconfigured"> {
  const token = await getDeviceToken();
  const res = await fetch(`${API_URL}/api/realtime/token`, {
    headers: { Authorization: `Bearer ${token ?? ""}`, Accept: "application/json" },
  });
  if (res.status === 503) return "unconfigured";
  if (!res.ok) throw new Error(`token ${res.status}`);
  return (await res.json()) as RealtimeTokenDTO;
}

/**
 * Subscribes to this screen's property, zone and screen channels with a
 * subscribe-only token. Every event just *signals* the sync engine; the
 * manifest endpoint stays the single source of truth, so a missed event is
 * harmless (the 60s fallback and reconnect sync catch up).
 */
export function startRealtime(
  onSignal: (s: RealtimeSignal) => void,
  onState: (s: RealtimeState) => void,
  onCommand: (cmd: DeviceCommandDTO) => void = () => undefined,
): () => void {
  let client: Ably.Realtime | null = null;
  let stopped = false;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let wasConnected = false;

  const connect = async () => {
    if (stopped) return;
    let first: RealtimeTokenDTO | "unconfigured";
    try {
      first = await fetchToken();
    } catch {
      onState("disconnected");
      retry = setTimeout(() => void connect(), 30_000);
      return;
    }
    if (first === "unconfigured") {
      onState("off");
      retry = setTimeout(() => void connect(), UNCONFIGURED_RETRY_MS);
      return;
    }
    if (stopped) return;
    onState("connecting");
    client = new Ably.Realtime({
      // Token renewals go back through our API, which re-checks the device token.
      authCallback: (_params, cb) => {
        fetchToken()
          .then((t) =>
            t === "unconfigured"
              ? cb("Realtime disabled", null)
              : cb(null, t.tokenRequest as unknown as Ably.TokenRequest),
          )
          .catch((err: unknown) => cb(err instanceof Error ? err.message : "token error", null));
      },
      // Ably retries forever with backoff; signage must never give up.
      disconnectedRetryTimeout: 5_000,
      suspendedRetryTimeout: 30_000,
      echoMessages: false,
    });

    client.connection.on((change) => {
      if (change.current === "connected") {
        onState("connected");
        // Anything published while we were away? Ask once.
        if (wasConnected) onSignal("reconnected");
        wasConnected = true;
      } else if (
        change.current === "disconnected" ||
        change.current === "suspended" ||
        change.current === "failed"
      ) {
        onState("disconnected");
      } else if (change.current === "connecting") {
        onState("connecting");
      }
    });

    for (const name of first.channels) {
      const ch = client.channels.get(name);
      void ch.subscribe((msg) => {
        if (msg.name === REALTIME_EVENTS.contentUpdated) onSignal("content");
        else if (msg.name === REALTIME_EVENTS.screenUpdated) onSignal("screen");
        else if (msg.name === REALTIME_EVENTS.screenRevoked) onSignal("revoked");
        else if (msg.name === REALTIME_EVENTS.command) onCommand(msg.data as DeviceCommandDTO);
      });
      if (name.startsWith("screen:"))
        void ch.presence.enter({ at: new Date().toISOString() }).catch(() => undefined);
    }
  };

  void connect();
  return () => {
    stopped = true;
    clearTimeout(retry);
    client?.close();
    client = null;
  };
}
