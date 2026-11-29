import { ORIENTATIONS, SCREEN_COMMANDS } from "@pulse/shared";
import { type InferSchemaType, Schema, type Types } from "mongoose";
import { baseOptions, defineModel } from "./_define";

const { ObjectId } = Schema.Types;

const telemetrySchema = new Schema(
  {
    appVersion: { type: String, default: null },
    buildNumber: { type: String, default: null },
    runtimeVersion: { type: String, default: null },
    otaUpdateId: { type: String, default: null },
    channel: { type: String, default: null },
    uptimeSec: { type: Number, default: null },
    freeStorageMb: { type: Number, default: null },
    totalMemoryMb: { type: Number, default: null },
    usedMemoryMb: { type: Number, default: null },
    resolution: { type: String, default: null },
    /** LAN address reported by the screen itself (useful on site). */
    ip: { type: String, default: null },
    /** Address the API saw the request from (NAT / public). */
    publicIp: { type: String, default: null },
    networkType: { type: String, default: null },
    androidVersion: { type: String, default: null },
    model: { type: String, default: null },
    abi: { type: String, default: null },
    isTv: { type: Boolean, default: null },
    kioskActive: { type: Boolean, default: null },
    deviceOwner: { type: Boolean, default: null },
    deviceUptimeSec: { type: Number, default: null },
    cacheMb: { type: Number, default: null },
    availMemoryMb: { type: Number, default: null },
    appMemoryMb: { type: Number, default: null },
    realtime: { type: String, default: null },
    lastSyncAt: { type: String, default: null },
    lastError: { type: String, default: null },
  },
  { _id: false },
);

// ── Screen ──────────────────────────────────────────────────────────────────
const screenSchema = new Schema(
  {
    propertyId: { type: ObjectId, ref: "Property", required: true },
    zoneId: { type: ObjectId, ref: "Zone", required: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    orientation: { type: String, enum: [...ORIENTATIONS, "auto"], default: "auto" },
    /** sha256 of the long-lived device token; never returned by the API. */
    deviceTokenHash: { type: String, default: null, select: false },
    tokenIssuedAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
    status: { type: String, enum: ["active", "revoked"], default: "active" },
    contentVersion: { type: Number, default: 0 },
    manifestEtag: { type: String, default: null },
    lastSeenAt: { type: Date, default: null },
    telemetry: { type: telemetrySchema, default: () => ({}) },
    settings: {
      showClock: { type: Boolean, default: true },
      showWeather: { type: Boolean, default: false },
      volume: { type: Number, default: 0, min: 0, max: 100 },
      kioskEnabled: { type: Boolean, default: false },
    },
    pairedBy: { type: ObjectId, ref: "User", default: null },
    pairedAt: { type: Date, default: null },
  },
  baseOptions,
);
screenSchema.index({ propertyId: 1, zoneId: 1 });
// Partial (not sparse): sparse still indexes explicit nulls, which would clash across unpaired screens.
screenSchema.index(
  { deviceTokenHash: 1 },
  { unique: true, partialFilterExpression: { deviceTokenHash: { $type: "string" } } },
);
screenSchema.index({ propertyId: 1, lastSeenAt: -1 });
export type ScreenDoc = InferSchemaType<typeof screenSchema> & { _id: Types.ObjectId };
export const Screen = defineModel("Screen", screenSchema);

// ── Pre-built manifest per screen (fast single read for the player) ─────────
const screenManifestSchema = new Schema(
  {
    screenId: { type: ObjectId, ref: "Screen", required: true, unique: true },
    propertyId: { type: ObjectId, ref: "Property", required: true },
    version: { type: Number, required: true },
    /** contentVersion + screen revision + day; a different key means rebuild. */
    cacheKey: { type: String, required: true },
    etag: { type: String, required: true },
    manifest: { type: Schema.Types.Mixed, required: true },
    builtAt: { type: Date, required: true },
  },
  { versionKey: false },
);
export const ScreenManifest = defineModel("ScreenManifest", screenManifestSchema);

// ── Pairing codes (6 digits shown on a new screen) ──────────────────────────
const pairingCodeSchema = new Schema(
  {
    code: { type: String, required: true, unique: true },
    /** Secret the device polls with; proves it is the screen that requested the code. */
    pollSecretHash: { type: String, required: true },
    deviceInfo: { type: telemetrySchema, default: () => ({}) },
    claimedScreenId: { type: ObjectId, ref: "Screen", default: null },
    /** Device token, encrypted, held only until the device collects it once. */
    pendingTokenEnc: { type: String, default: null, select: false },
    expiresAt: { type: Date, required: true },
  },
  baseOptions,
);
pairingCodeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const PairingCode = defineModel("PairingCode", pairingCodeSchema);

// ── Remote commands ─────────────────────────────────────────────────────────
const screenCommandSchema = new Schema(
  {
    screenId: { type: ObjectId, ref: "Screen", required: true },
    propertyId: { type: ObjectId, ref: "Property", required: true },
    type: { type: String, enum: SCREEN_COMMANDS, required: true },
    payload: { type: Schema.Types.Mixed, default: null },
    status: {
      type: String,
      enum: ["pending", "delivered", "acked", "failed", "expired"],
      default: "pending",
    },
    result: { type: Schema.Types.Mixed, default: null },
    issuedBy: { type: ObjectId, ref: "User", required: true },
    deliveredAt: { type: Date, default: null },
    ackedAt: { type: Date, default: null },
  },
  baseOptions,
);
screenCommandSchema.index({ screenId: 1, status: 1, createdAt: 1 });
screenCommandSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 30 });
export const ScreenCommand = defineModel("ScreenCommand", screenCommandSchema);

// ── Heartbeat history (time-series, 14-day retention) ───────────────────────
const screenHeartbeatSchema = new Schema(
  {
    at: { type: Date, required: true },
    meta: {
      screenId: { type: ObjectId, required: true },
      propertyId: { type: ObjectId, required: true },
    },
    contentVersion: { type: Number, default: null },
    telemetry: { type: telemetrySchema, default: () => ({}) },
  },
  {
    versionKey: false,
    timeseries: { timeField: "at", metaField: "meta", granularity: "minutes" },
    expireAfterSeconds: 60 * 60 * 24 * 14,
  },
);
export const ScreenHeartbeat = defineModel("ScreenHeartbeat", screenHeartbeatSchema);

// ── Sideload APK releases ───────────────────────────────────────────────────
const appReleaseSchema = new Schema(
  {
    versionName: { type: String, required: true, maxlength: 40 },
    versionCode: { type: Number, required: true, unique: true, min: 1 },
    runtimeVersion: { type: String, default: null },
    /** Object key in the private APK bucket; downloads use short-lived signed URLs. */
    storageKey: { type: String, required: true },
    sha256: { type: String, required: true },
    bytes: { type: Number, required: true },
    releaseNotes: { type: String, default: "", maxlength: 4000 },
    mandatory: { type: Boolean, default: false },
    /** Pulled releases stay listed for audit but aren't offered to screens. */
    withdrawnAt: { type: Date, default: null },
    createdBy: { type: String, default: "ci" },
  },
  baseOptions,
);
appReleaseSchema.index({ withdrawnAt: 1, versionCode: -1 });
export type AppReleaseDoc = InferSchemaType<typeof appReleaseSchema> & { _id: Types.ObjectId };
export const AppRelease = defineModel("AppRelease", appReleaseSchema);
