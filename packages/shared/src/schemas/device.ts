import { z } from "zod";
import {
  ORIENTATIONS,
  SCREEN_COMMANDS,
  type ScreenCommand as ScreenCommandType,
} from "../constants";
import { objectId } from "./common";
import { text } from "./content";

const short = (max = 64) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null);

/** What a screen reports about itself (no personal data). */
export const deviceInfoSchema = z.object({
  appVersion: short(32),
  buildNumber: short(32),
  runtimeVersion: short(64),
  otaUpdateId: short(64),
  channel: short(32),
  androidVersion: short(32),
  model: short(80),
  abi: short(32),
  isTv: z
    .boolean()
    .nullish()
    .transform((v) => v ?? null),
  resolution: short(32),
});
export type DeviceInfo = z.output<typeof deviceInfoSchema>;

export const pairStartSchema = z.object({ device: deviceInfoSchema.default({} as never) });

export const pairingCode = z
  .string()
  .regex(/^\d{6}$/, "Enter the 6-digit code shown on the screen");

export const pairStatusSchema = z.object({
  code: pairingCode,
  pollSecret: z.string().regex(/^[A-Za-z0-9_-]{32,128}$/),
});

export const SCREEN_ORIENTATIONS = [...ORIENTATIONS, "auto"] as const;
export type ScreenOrientation = (typeof SCREEN_ORIENTATIONS)[number];

export const claimScreenSchema = z.object({
  code: pairingCode,
  name: text(100, 2),
  zoneId: objectId,
  orientation: z.enum(SCREEN_ORIENTATIONS).default("auto"),
});
export type ClaimScreenInput = z.input<typeof claimScreenSchema>;

export const screenSettingsSchema = z.object({
  showClock: z.boolean(),
  showWeather: z.boolean(),
  volume: z.number().int().min(0).max(100),
  /** Lock-task kiosk; takes effect only on devices provisioned as device owner. */
  kioskEnabled: z.boolean(),
});

export const updateScreenSchema = z
  .object({
    name: text(100, 2),
    zoneId: objectId,
    orientation: z.enum(SCREEN_ORIENTATIONS),
    settings: screenSettingsSchema.partial(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");
export type UpdateScreenInput = z.infer<typeof updateScreenSchema>;

export const previewQuerySchema = z
  .object({
    zoneId: objectId.optional(),
    screenId: objectId.optional(),
    source: z.enum(["draft", "published"]).default("draft"),
  })
  .refine((q) => q.zoneId || q.screenId, "Choose a zone or a screen");

export interface PairStartDTO {
  code: string;
  pollSecret: string;
  expiresAt: string;
  /** Opens the CMS pairing form with the code filled in (rendered as a QR on the screen). */
  pairUrl: string;
}

export type PairStatusDTO =
  | { status: "pending"; expiresAt: string }
  | { status: "expired" }
  | { status: "paired"; screenId: string; deviceToken: string };

export interface ScreenDTO {
  id: string;
  propertyId: string;
  zoneId: string;
  zoneName: string | null;
  name: string;
  orientation: ScreenOrientation;
  status: "active" | "revoked";
  online: boolean;
  lastSeenAt: string | null;
  contentVersion: number;
  propertyContentVersion: number;
  settings: z.infer<typeof screenSettingsSchema>;
  telemetry: Partial<DeviceInfo> & Partial<HeartbeatTelemetry> & { publicIp?: string | null };
  pairedAt: string | null;
}

/** Response of GET /api/player/session — lets a screen confirm its token and identity. */
export interface PlayerSessionDTO {
  screenId: string;
  screenName: string;
  propertyId: string;
  propertyName: string;
  serverTime: string;
}

// ── Heartbeat & remote commands (Phase 5) ───────────────────────────────────

const num = (max: number) =>
  z
    .number()
    .finite()
    .min(0)
    .max(max)
    .nullish()
    .transform((v) => (v == null ? null : Math.round(v * 10) / 10));

/** Live health a screen reports every 60s (no personal data). */
export const heartbeatTelemetrySchema = z.object({
  uptimeSec: num(10 ** 9),
  deviceUptimeSec: num(10 ** 9),
  freeStorageMb: num(10 ** 8),
  cacheMb: num(10 ** 8),
  totalMemoryMb: num(10 ** 6),
  availMemoryMb: num(10 ** 6),
  appMemoryMb: num(10 ** 6),
  networkType: short(24),
  ip: short(45),
  kioskActive: z
    .boolean()
    .nullish()
    .transform((v) => v ?? null),
  deviceOwner: z
    .boolean()
    .nullish()
    .transform((v) => v ?? null),
  realtime: z
    .enum(["off", "connecting", "connected", "disconnected"])
    .nullish()
    .transform((v) => v ?? null),
  lastSyncAt: z.iso
    .datetime({ offset: true })
    .nullish()
    .transform((v) => v ?? null),
  lastError: short(300),
  /** e.g. "ota:downloaded", "apk:1.2.0 pending install" — shown in the CMS. */
  updateStatus: short(120),
});
export type HeartbeatTelemetry = z.output<typeof heartbeatTelemetrySchema>;

export const heartbeatSchema = z.object({
  /** contentVersion of the manifest the screen is actually playing. */
  contentVersion: z.number().int().min(0).nullable(),
  device: deviceInfoSchema.partial().default({}),
  telemetry: heartbeatTelemetrySchema.partial().default({}),
});

export interface DeviceCommandDTO {
  id: string;
  type: ScreenCommandType;
  payload: Record<string, unknown> | null;
  createdAt: string;
}

export interface HeartbeatResponseDTO {
  serverTime: string;
  /** Property contentVersion — if the screen is behind, it re-syncs. */
  contentVersion: number;
  /** Commands not yet acknowledged (also pushed via realtime; this is the fallback). */
  commands: DeviceCommandDTO[];
}

export const issueCommandSchema = z.object({
  type: z.enum(SCREEN_COMMANDS),
  payload: z.record(z.string(), z.union([z.string().max(200), z.number(), z.boolean()])).optional(),
});

export const commandAckSchema = z.object({
  status: z.enum(["acked", "failed"]),
  /** Small JSON result (e.g. diagnostics); bounded to keep the audit trail lean. */
  result: z
    .record(z.string(), z.unknown())
    .nullish()
    .transform((v) => v ?? null)
    .refine((v) => JSON.stringify(v ?? null).length <= 16_000, "Result too large"),
});

export interface ScreenCommandDTO {
  id: string;
  type: ScreenCommandType;
  status: "pending" | "delivered" | "acked" | "failed" | "expired";
  createdAt: string;
  deliveredAt: string | null;
  ackedAt: string | null;
  result: Record<string, unknown> | null;
  issuedByName: string | null;
}

export const maintenancePinSchema = z.object({
  /** 4–8 digits, or null to remove (locks the maintenance menu). */
  pin: z
    .string()
    .regex(/^\d{4,8}$/, "Use 4 to 8 digits")
    .nullable(),
});

export interface HeartbeatPointDTO {
  at: string;
  appMemoryMb: number | null;
  availMemoryMb: number | null;
  freeStorageMb: number | null;
  contentVersion: number | null;
}
