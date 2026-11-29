import Constants from "expo-constants";

/** CMS/API origin, baked in at build time (EXPO_PUBLIC_API_URL). */
export const API_URL: string = (
  process.env.EXPO_PUBLIC_API_URL ??
  (Constants.expoConfig?.extra as { apiUrl?: string } | undefined)?.apiUrl ??
  ""
).replace(/\/$/, "");

/** Fallback sync interval; realtime (Ably) signals trigger syncs in between. */
export const SYNC_INTERVAL_MS = 60_000;
export const PAIR_POLL_MS = 3_000;
