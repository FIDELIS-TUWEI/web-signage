import { FOREX_CURRENCIES, OUTLETS, PUBLISH_STATUSES, SLIDE_TEMPLATES } from "@pulse/shared";
import { type InferSchemaType, Schema, type Types } from "mongoose";
import { baseOptions, defineModel } from "./_define";

const { ObjectId } = Schema.Types;

/**
 * Draft → Publish model shared by events, promotions, forex boards and playlists:
 *   - editors change `draft`
 *   - publishing copies draft → `published`, bumps `version` and writes a Revision
 *   - the player manifest is built only from `published`
 */
const publishFields = {
  propertyId: { type: ObjectId, ref: "Property", required: true },
  status: { type: String, enum: PUBLISH_STATUSES, required: true, default: "draft" },
  version: { type: Number, required: true, default: 0 },
  hasUnpublishedChanges: { type: Boolean, default: true },
  publishedAt: { type: Date, default: null },
  publishedBy: { type: ObjectId, ref: "User", default: null },
  createdBy: { type: ObjectId, ref: "User", required: true },
  updatedBy: { type: ObjectId, ref: "User", required: true },
};

const windowSchema = new Schema(
  {
    /** 0 = Sunday. Empty = every day. */
    days: { type: [Number], default: [] },
    /** "HH:mm" in the property timezone; null = all day. */
    startTime: { type: String, default: null },
    endTime: { type: String, default: null },
    from: { type: Date, default: null },
    until: { type: Date, default: null },
  },
  { _id: false },
);

// ── Media library ───────────────────────────────────────────────────────────
const mediaSchema = new Schema(
  {
    propertyId: { type: ObjectId, ref: "Property", required: true },
    kind: { type: String, enum: ["image", "video"], required: true },
    title: { type: String, required: true, trim: true, maxlength: 150 },
    provider: { type: String, enum: ["cloudinary", "s3"], required: true },
    providerId: { type: String, required: true },
    url: { type: String, required: true },
    renditions: {
      type: new Schema(
        {
          hd: { type: String, default: null },
          sd: { type: String, default: null },
          poster: { type: String, default: null },
          thumb: { type: String, default: null },
        },
        { _id: false },
      ),
      default: () => ({}),
    },
    mime: { type: String, required: true },
    bytes: { type: Number, required: true, min: 0 },
    width: { type: Number, default: null },
    height: { type: Number, default: null },
    durationSec: { type: Number, default: null },
    /** Provider checksum (Cloudinary ETag, MD5) — lets the player verify cached files. */
    checksum: { type: String, default: null },
    /** Provider version; part of every rendition URL, so URLs change when a file is replaced. */
    providerVersion: { type: Number, default: null },
    uploadedBy: { type: ObjectId, ref: "User", required: true },
    deletedAt: { type: Date, default: null },
  },
  baseOptions,
);
mediaSchema.index({ propertyId: 1, deletedAt: 1, createdAt: -1 });
export type MediaDoc = InferSchemaType<typeof mediaSchema> & { _id: Types.ObjectId };
export const Media = defineModel("Media", mediaSchema);

// ── Events ──────────────────────────────────────────────────────────────────
const eventContent = new Schema(
  {
    title: { type: String, required: true, maxlength: 150 },
    description: { type: String, default: "", maxlength: 1000 },
    venueId: { type: ObjectId, ref: "Venue", default: null },
    venueText: { type: String, default: null, maxlength: 120 },
    startAt: { type: Date, required: true },
    endAt: { type: Date, required: true },
    hostName: { type: String, default: null, maxlength: 120 },
    hostLogoMediaId: { type: ObjectId, ref: "Media", default: null },
    imageMediaId: { type: ObjectId, ref: "Media", default: null },
    /** Visibility on screens; defaults to the event's own day when null. */
    showFrom: { type: Date, default: null },
    showUntil: { type: Date, default: null },
  },
  { _id: false },
);
const eventSchema = new Schema(
  {
    ...publishFields,
    draft: { type: eventContent, required: true },
    published: { type: eventContent, default: null },
  },
  baseOptions,
);
eventSchema.index({ propertyId: 1, status: 1, "published.startAt": 1 });
eventSchema.index({ propertyId: 1, "published.endAt": 1 });
export type EventDoc = InferSchemaType<typeof eventSchema> & { _id: Types.ObjectId };
export const SignageEvent = defineModel("Event", eventSchema);

// ── Promotions / discounts ──────────────────────────────────────────────────
const promoContent = new Schema(
  {
    title: { type: String, required: true, maxlength: 150 },
    details: { type: String, default: "", maxlength: 1000 },
    mediaId: { type: ObjectId, ref: "Media", default: null },
    outlet: { type: String, enum: OUTLETS, required: true },
    priceText: { type: String, default: null, maxlength: 60 },
    validFrom: { type: Date, default: null },
    validTo: { type: Date, default: null },
    terms: { type: String, default: null, maxlength: 600 },
  },
  { _id: false },
);
const promotionSchema = new Schema(
  {
    ...publishFields,
    draft: { type: promoContent, required: true },
    published: { type: promoContent, default: null },
  },
  baseOptions,
);
promotionSchema.index({ propertyId: 1, status: 1, "published.validTo": 1 });
export type PromotionDoc = InferSchemaType<typeof promotionSchema> & { _id: Types.ObjectId };
export const Promotion = defineModel("Promotion", promotionSchema);

// ── Forex board (one per property, rates vs KES, set in-house) ──────────────
const forexContent = new Schema(
  {
    rates: {
      type: [
        new Schema(
          {
            code: { type: String, enum: FOREX_CURRENCIES, required: true },
            buy: { type: Number, required: true, min: 0 },
            sell: { type: Number, required: true, min: 0 },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    note: { type: String, default: null, maxlength: 200 },
  },
  { _id: false },
);
const forexBoardSchema = new Schema(
  {
    ...publishFields,
    propertyId: { type: ObjectId, ref: "Property", required: true, unique: true },
    draft: { type: forexContent, required: true, default: () => ({ rates: [] }) },
    published: { type: forexContent, default: null },
  },
  baseOptions,
);
export type ForexBoardDoc = InferSchemaType<typeof forexBoardSchema> & { _id: Types.ObjectId };
export const ForexBoard = defineModel("ForexBoard", forexBoardSchema);

// ── Playlists (slides + where/when they play) ───────────────────────────────
const slideSchema = new Schema(
  {
    key: { type: String, required: true },
    template: { type: String, enum: SLIDE_TEMPLATES, required: true },
    mediaId: { type: ObjectId, ref: "Media", default: null },
    promotionId: { type: ObjectId, ref: "Promotion", default: null },
    /** Template-specific options (e.g. events board filter, welcome text). */
    options: { type: Schema.Types.Mixed, default: {} },
    durationSec: { type: Number, required: true, min: 3, max: 600, default: 10 },
    transition: { type: String, enum: ["fade", "slide", "none"], default: "fade" },
    window: { type: windowSchema, default: null },
  },
  { _id: false },
);
const assignmentSchema = new Schema(
  {
    targetType: { type: String, enum: ["property", "zone", "screen"], required: true },
    targetId: { type: ObjectId, required: true },
    priority: { type: Number, default: 1, min: 1, max: 10 },
    window: { type: windowSchema, default: null },
  },
  { _id: false },
);
const playlistContent = new Schema(
  {
    name: { type: String, required: true, maxlength: 150 },
    slides: { type: [slideSchema], default: [] },
    assignments: { type: [assignmentSchema], default: [] },
  },
  { _id: false },
);
const playlistSchema = new Schema(
  {
    ...publishFields,
    draft: { type: playlistContent, required: true },
    published: { type: playlistContent, default: null },
  },
  baseOptions,
);
playlistSchema.index({ propertyId: 1, status: 1 });
playlistSchema.index({ "published.assignments.targetId": 1 });
playlistSchema.index({ "draft.slides.mediaId": 1 });
playlistSchema.index({ "published.slides.mediaId": 1 });
export type PlaylistDoc = InferSchemaType<typeof playlistSchema> & { _id: Types.ObjectId };
export const Playlist = defineModel("Playlist", playlistSchema);

// ── Revisions (immutable published snapshots → one-click rollback) ──────────
const revisionSchema = new Schema(
  {
    propertyId: { type: ObjectId, ref: "Property", required: true },
    entityType: {
      type: String,
      enum: ["event", "promotion", "forex_board", "playlist"],
      required: true,
    },
    entityId: { type: ObjectId, required: true },
    version: { type: Number, required: true },
    snapshot: { type: Schema.Types.Mixed, required: true },
    publishedBy: { type: ObjectId, ref: "User", required: true },
    publishedAt: { type: Date, required: true },
    kind: { type: String, enum: ["publish", "rollback"], default: "publish" },
    rolledBackFrom: { type: Number, default: null },
  },
  { versionKey: false, strict: "throw" },
);
revisionSchema.index({ entityType: 1, entityId: 1, version: -1 }, { unique: true });
export type RevisionDoc = InferSchemaType<typeof revisionSchema> & { _id: Types.ObjectId };
export const Revision = defineModel("Revision", revisionSchema);
