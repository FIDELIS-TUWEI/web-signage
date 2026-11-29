import { z } from "zod";
import { text } from "./content";

/** Sideload APK releases of the player (Play Store builds never use these). */

export const apkVersionCode = z.number().int().min(1).max(2_100_000_000);
export const apkVersionName = z
  .string()
  .trim()
  .regex(/^\d+\.\d+\.\d+([-+][\w.]+)?$/, "Use a version like 1.2.3");
export const sha256Hex = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-f0-9]{64}$/, "Expected a SHA-256 hex digest");
export const apkStorageKey = z
  .string()
  .regex(/^player\/apk\/[\w.-]{1,120}\.apk$/, "Invalid storage key");

export const releaseUploadUrlSchema = z.object({
  versionCode: apkVersionCode,
  versionName: apkVersionName,
});

export const registerReleaseSchema = z.object({
  versionCode: apkVersionCode,
  versionName: apkVersionName,
  storageKey: apkStorageKey,
  sha256: sha256Hex,
  bytes: z
    .number()
    .int()
    .min(1024)
    .max(500 * 1024 * 1024),
  releaseNotes: text(4000).default(""),
  mandatory: z.boolean().default(false),
});
export type RegisterReleaseInput = z.input<typeof registerReleaseSchema>;

export const updateReleaseSchema = z
  .object({
    releaseNotes: text(4000),
    mandatory: z.boolean(),
    withdrawn: z.boolean(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");

export const latestQuerySchema = z.object({ versionCode: z.coerce.number().int().min(0) });

export interface AppReleaseDTO {
  id: string;
  versionName: string;
  versionCode: number;
  sha256: string;
  bytes: number;
  releaseNotes: string;
  mandatory: boolean;
  withdrawn: boolean;
  createdAt: string;
  createdBy: string;
}

export interface UploadUrlDTO {
  storageKey: string;
  uploadUrl: string;
  /** Headers the PUT must send (signed). */
  headers: Record<string, string>;
  expiresAt: string;
}

export interface DownloadLinkDTO {
  url: string;
  expiresAt: string;
}

export type LatestReleaseDTO =
  | { available: false }
  | {
      available: true;
      versionCode: number;
      versionName: string;
      sha256: string;
      bytes: number;
      mandatory: boolean;
      releaseNotes: string;
      /** Short-lived download URL. */
      url: string;
    };
