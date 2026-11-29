import { ROLES, USER_STATUSES } from "@signage/shared";
import { type InferSchemaType, Schema, type Types } from "mongoose";
import { baseOptions, defineModel } from "./_define";

const { ObjectId } = Schema.Types;

// ── User ────────────────────────────────────────────────────────────────────
// Personal data is deliberately minimal (Kenya DPA): name + work email only.
const userSchema = new Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    passwordHash: { type: String, default: null, select: false },
    role: { type: String, enum: ROLES, required: true },
    /** Empty for super admins (they have implicit access to every property). */
    propertyIds: { type: [{ type: ObjectId, ref: "Property" }], default: [] },
    status: { type: String, enum: USER_STATUSES, required: true, default: "invited" },
    failedLoginCount: { type: Number, default: 0 },
    lockedUntil: { type: Date, default: null },
    totp: {
      type: new Schema(
        {
          enabled: { type: Boolean, default: false },
          secretEnc: { type: String, default: null },
          pendingSecretEnc: { type: String, default: null },
          /** Replay protection: last accepted TOTP time step. */
          lastTimeStep: { type: Number, default: 0 },
        },
        { _id: false },
      ),
      default: () => ({}),
      select: false,
    },
    lastLoginAt: { type: Date, default: null },
    passwordChangedAt: { type: Date, default: null },
    invitedBy: { type: ObjectId, ref: "User", default: null },
    /** Set when personal data is erased on request; the record is kept for audit integrity. */
    erasedAt: { type: Date, default: null },
  },
  baseOptions,
);
userSchema.index({ propertyIds: 1, role: 1 });
userSchema.index({ status: 1 });
export type UserDoc = InferSchemaType<typeof userSchema> & { _id: Types.ObjectId };
export const User = defineModel("User", userSchema);

// ── Session (server-side; the Auth.js cookie only carries the session id) ──
const sessionSchema = new Schema(
  {
    /** sha256 of the session id held in the encrypted cookie. */
    _id: { type: String },
    userId: { type: ObjectId, ref: "User", required: true },
    createdAt: { type: Date, required: true, default: () => new Date() },
    lastActiveAt: { type: Date, required: true, default: () => new Date() },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    /** Truncated user agent for the "active sessions" list. */
    userAgent: { type: String, default: null, maxlength: 200 },
    ipHash: { type: String, default: null },
  },
  { versionKey: false, strict: "throw" },
);
sessionSchema.index({ userId: 1 });
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export type SessionDoc = InferSchemaType<typeof sessionSchema>;
export const Session = defineModel("Session", sessionSchema);

// ── One-time tokens (invites, password resets) ──────────────────────────────
const authTokenSchema = new Schema(
  {
    type: { type: String, enum: ["invite", "reset"], required: true },
    tokenHash: { type: String, required: true, unique: true },
    userId: { type: ObjectId, ref: "User", required: true },
    createdBy: { type: ObjectId, ref: "User", default: null },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
  },
  baseOptions,
);
authTokenSchema.index({ userId: 1, type: 1 });
authTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export type AuthTokenDoc = InferSchemaType<typeof authTokenSchema> & { _id: Types.ObjectId };
export const AuthToken = defineModel("AuthToken", authTokenSchema);

// ── Rate-limit buckets (works across serverless instances and on Lightsail) ─
const rateLimitSchema = new Schema(
  {
    _id: { type: String },
    count: { type: Number, required: true, default: 0 },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false },
);
rateLimitSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const RateLimit = defineModel("RateLimit", rateLimitSchema);

// ── Audit log ───────────────────────────────────────────────────────────────
const auditLogSchema = new Schema(
  {
    at: { type: Date, required: true, default: () => new Date() },
    actor: {
      type: { type: String, enum: ["user", "device", "system"], required: true },
      id: { type: ObjectId, default: null },
      label: { type: String, required: true, maxlength: 120 },
    },
    /** Properties this entry concerns — drives who may read it. Empty = global (super admin only). */
    propertyIds: { type: [{ type: ObjectId, ref: "Property" }], default: [] },
    /** dotted verb, e.g. "user.invite", "event.publish", "auth.login_failed" */
    action: { type: String, required: true, maxlength: 60 },
    entity: {
      type: { type: String, required: true, maxlength: 40 },
      id: { type: ObjectId, default: null },
      label: { type: String, default: null, maxlength: 200 },
    },
    /** Flattened before/after diff with secrets redacted. */
    changes: { type: Schema.Types.Mixed, default: null },
    meta: { type: Schema.Types.Mixed, default: null },
    requestId: { type: String, default: null },
    ipHash: { type: String, default: null },
    /** Retention: documents are purged by a TTL index once this passes. */
    expireAt: { type: Date, required: true },
  },
  { versionKey: false, strict: "throw" },
);
auditLogSchema.index({ propertyIds: 1, at: -1 });
auditLogSchema.index({ at: -1 });
auditLogSchema.index({ "actor.id": 1, at: -1 });
auditLogSchema.index({ "entity.type": 1, "entity.id": 1, at: -1 });
auditLogSchema.index({ action: 1, at: -1 });
auditLogSchema.index({ expireAt: 1 }, { expireAfterSeconds: 0 });
export type AuditLogDoc = InferSchemaType<typeof auditLogSchema> & { _id: Types.ObjectId };
export const AuditLog = defineModel("AuditLog", auditLogSchema);
