/** Ably channel names. Keep these the single source of truth for API and player. */
export const channels = {
  property: (propertyId: string) => `property:${propertyId}`,
  zone: (zoneId: string) => `zone:${zoneId}`,
  screen: (screenId: string) => `screen:${screenId}`,
  /** Admin-only feed: screen status, activity. Never granted to devices. */
  adminProperty: (propertyId: string) => `admin:property:${propertyId}`,
} as const;

export const REALTIME_EVENTS = {
  /** Published content changed → screens re-fetch their manifest. */
  contentUpdated: "content.updated",
  /** This screen's own settings changed → re-fetch manifest. */
  screenUpdated: "screen.updated",
  /** This screen was unpaired → re-fetch (gets 401) and return to pairing. */
  screenRevoked: "screen.revoked",
  /** Remote command for one screen (Phase 5). */
  command: "command",
  /** CMS feed: a screen synced, changed or was unpaired. */
  screenStatus: "screen.status",
} as const;

export interface ContentUpdatedEvent {
  type: typeof REALTIME_EVENTS.contentUpdated;
  version: number;
  /** e.g. "property:<id>", "zone:<id>", "screen:<id>" */
  scope: string;
  at: string;
}

/** Device realtime tokens live this long; the SDK renews them through the token endpoint. */
export const REALTIME_TOKEN_TTL_MS = 60 * 60_000;

/** Response of GET /api/realtime/token when realtime is configured. */
export interface RealtimeTokenDTO {
  tokenRequest: Record<string, unknown>;
  channels: string[];
}
