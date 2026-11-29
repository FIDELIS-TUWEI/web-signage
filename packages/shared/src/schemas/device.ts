import { z } from "zod";
import { ORIENTATIONS } from "../constants";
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
  telemetry: Partial<DeviceInfo> & {
    ip?: string | null;
    networkType?: string | null;
    uptimeSec?: number | null;
    freeStorageMb?: number | null;
  };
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
