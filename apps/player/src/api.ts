import type { LatestReleaseDTO, WeatherDTO } from "@pulse/shared";
import type {
  Manifest,
  PairStartDTO,
  PairStatusDTO,
  PlayerSessionDTO,
  DeviceInfo,
  HeartbeatResponseDTO,
} from "@pulse/shared";
import { ApiClientError, createApiClient } from "@pulse/shared/api-client";
import { observeServerTime } from "./clock";
import { API_URL } from "./config";
import { collectDeviceInfo } from "./device-info";
import { getDeviceToken } from "./storage";

/** Fetch wrapper that also tracks server time from every response. */
const timedFetch: typeof fetch = async (input, init) => {
  const sentAt = Date.now();
  const res = await fetch(input, init);
  observeServerTime(
    res.headers.get("x-server-time") ?? res.headers.get("date"),
    sentAt,
    Date.now(),
  );
  return res;
};

const client = createApiClient({
  baseUrl: API_URL,
  getToken: getDeviceToken,
  fetchImpl: timedFetch,
  defaultHeaders: { "x-pulse-client": "player" },
});

export const startPairing = () =>
  client.post<PairStartDTO>("/api/player/pair", { device: collectDeviceInfo() });

export const pairingStatus = (code: string, pollSecret: string) =>
  client.post<PairStatusDTO>("/api/player/pair/status", { code, pollSecret });

export const getSession = () => client.get<PlayerSessionDTO>("/api/player/session");

export type ManifestResult =
  { status: "updated"; manifest: Manifest; etag: string | null } | { status: "unchanged" };

/** Conditional GET: an unchanged manifest costs a 304 with no body. */
export async function fetchManifest(
  etag: string | null,
  signal?: AbortSignal,
): Promise<ManifestResult> {
  const token = await getDeviceToken();
  const headers: Record<string, string> = {
    Accept: "application/json",
    "x-pulse-client": "player",
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (etag) headers["If-None-Match"] = etag;
  const res = await timedFetch(`${API_URL}/api/player/manifest`, { headers, signal });
  if (res.status === 304) return { status: "unchanged" };
  if (!res.ok) {
    let code = "http_error";
    try {
      code = ((await res.json()) as { error?: { code?: string } }).error?.code ?? code;
    } catch {
      /* non-JSON error body */
    }
    throw new ApiClientError(res.status, code, `Manifest request failed (${res.status})`);
  }
  return {
    status: "updated",
    manifest: (await res.json()) as Manifest,
    etag: res.headers.get("etag"),
  };
}

/** True when the server says this screen was unpaired / its token revoked. */
export function isRevoked(err: unknown): boolean {
  return err instanceof ApiClientError && err.status === 401;
}

// ── Heartbeat, command acks, self-unpair, weather ───────────────────────────

export const sendHeartbeat = (body: {
  contentVersion: number | null;
  device: Partial<DeviceInfo>;
  telemetry: Record<string, unknown>;
}) => client.post<HeartbeatResponseDTO>("/api/player/heartbeat", body);

export const ackCommand = (
  id: string,
  body: { status: "acked" | "failed"; result: Record<string, unknown> | null },
) => client.post<void>(`/api/player/commands/${encodeURIComponent(id)}/ack`, body);

export const unpairSelf = () => client.post<void>("/api/player/unpair");

export const getWeather = () => client.get<{ weather: WeatherDTO | null }>("/api/player/weather");

export const getLatestRelease = (versionCode: number) =>
  client.get<LatestReleaseDTO>("/api/app/latest", { versionCode });
