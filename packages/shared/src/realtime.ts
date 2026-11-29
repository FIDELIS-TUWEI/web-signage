/** Ably channel names. Keep these the single source of truth for API and player. */
export const channels = {
  property: (propertyId: string) => `property:${propertyId}`,
  zone: (zoneId: string) => `zone:${zoneId}`,
  screen: (screenId: string) => `screen:${screenId}`,
  /** Admin-only feed: screen status, activity. Never granted to devices. */
  adminProperty: (propertyId: string) => `admin:property:${propertyId}`,
} as const;

export const REALTIME_EVENTS = {
  contentUpdated: "content.updated",
  command: "command",
  screenStatus: "screen.status",
} as const;

export interface ContentUpdatedEvent {
  type: typeof REALTIME_EVENTS.contentUpdated;
  version: number;
  /** e.g. "property:<id>", "zone:<id>", "screen:<id>" */
  scope: string;
}
