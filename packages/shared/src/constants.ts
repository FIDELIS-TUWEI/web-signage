/**
 * Product identity. The platform is white-label: hotel names (e.g. the
 * properties it serves) are tenant data and must never appear here.
 */
export const PRODUCT = {
  name: "Pulse Digital Signage Solutions",
  shortName: "Pulse Signage",
  /** Android applicationId / Play Store package. Cannot change once published on Google Play. */
  androidPackage: "com.pulsedigitalsignage.player",
  /** Deep-link scheme for the player app (pairing QR codes). */
  scheme: "pulsesignage",
  playerName: "Pulse Signage Player",
} as const;

export const DEFAULT_TIMEZONE = "Africa/Nairobi";

export const ROLES = ["super_admin", "it_manager", "content_editor", "viewer"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  super_admin: "Super Admin",
  it_manager: "IT Manager",
  content_editor: "Content Editor",
  viewer: "Viewer",
};

export const USER_STATUSES = ["invited", "active", "disabled"] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const ZONE_KINDS = [
  "lobby",
  "reception",
  "restaurant",
  "conference",
  "bar",
  "spa",
  "pool",
  "gym",
  "corridor",
  "other",
] as const;
export type ZoneKind = (typeof ZONE_KINDS)[number];

export const OUTLETS = [
  "restaurant",
  "bar",
  "spa",
  "pool",
  "rooms",
  "conference",
  "other",
] as const;
export type Outlet = (typeof OUTLETS)[number];

/** Currencies quoted against KES on the forex board. */
export const FOREX_CURRENCIES = [
  "USD",
  "EUR",
  "GBP",
  "AED",
  "CHF",
  "JPY",
  "CNY",
  "INR",
  "ZAR",
  "CAD",
  "AUD",
  "TZS",
  "UGX",
  "RWF",
] as const;
export type ForexCurrency = (typeof FOREX_CURRENCIES)[number];
export const FOREX_BASE_CURRENCY = "KES";

export const PUBLISH_STATUSES = ["draft", "published", "archived"] as const;
export type PublishStatus = (typeof PUBLISH_STATUSES)[number];

export const SLIDE_TEMPLATES = [
  "media",
  "events_board",
  "promo",
  "forex_board",
  "welcome",
  "clock",
] as const;
export type SlideTemplate = (typeof SLIDE_TEMPLATES)[number];

export const ORIENTATIONS = ["landscape", "portrait"] as const;
export type Orientation = (typeof ORIENTATIONS)[number];

export const SCREEN_COMMANDS = [
  "refresh_content",
  "reload_app",
  "clear_cache",
  "identify",
  "report_diagnostics",
  "check_app_update",
] as const;
export type ScreenCommand = (typeof SCREEN_COMMANDS)[number];

export const AUTH_LIMITS = {
  passwordMinLength: 12,
  passwordMaxLength: 128,
  maxFailedLogins: 5,
  lockoutMinutes: 15,
  /** Idle timeout for admin sessions. */
  sessionIdleMinutes: 60,
  /** Absolute session lifetime regardless of activity. */
  sessionMaxHours: 12,
  inviteTtlHours: 72,
  resetTtlHours: 2,
} as const;
