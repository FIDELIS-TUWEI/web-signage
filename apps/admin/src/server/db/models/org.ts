import { DEFAULT_TIMEZONE, THEME_KEYS, ZONE_KINDS } from "@signage/shared";
import { type InferSchemaType, Schema, type Types } from "mongoose";
import { baseOptions, defineModel } from "./_define";

const { ObjectId } = Schema.Types;

// ── Property ────────────────────────────────────────────────────────────────
const propertySchema = new Schema(
  {
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 60,
    },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    timezone: { type: String, required: true, default: DEFAULT_TIMEZONE },
    themeKey: { type: String, enum: THEME_KEYS, required: true, default: "neutral" },
    logoMediaId: { type: ObjectId, ref: "Media", default: null },
    /** Monotonic counter; screens' contentVersion values are drawn from it. */
    contentVersion: { type: Number, required: true, default: 0, min: 0 },
    settings: {
      forexStaleHours: { type: Number, default: 24, min: 1, max: 168 },
      weatherLocation: { type: String, default: null, maxlength: 80 },
      /** bcrypt hash of the player maintenance-menu PIN. */
      maintenancePinHash: { type: String, default: null, select: false },
    },
  },
  baseOptions,
);
export type PropertyDoc = InferSchemaType<typeof propertySchema> & { _id: Types.ObjectId };
export const Property = defineModel("Property", propertySchema);

// ── Zone (Lobby, Reception, Restaurant…) ────────────────────────────────────
const zoneSchema = new Schema(
  {
    propertyId: { type: ObjectId, ref: "Property", required: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    slug: { type: String, required: true, lowercase: true, trim: true, maxlength: 60 },
    kind: { type: String, enum: ZONE_KINDS, required: true },
  },
  baseOptions,
);
zoneSchema.index({ propertyId: 1, slug: 1 }, { unique: true });
export type ZoneDoc = InferSchemaType<typeof zoneSchema> & { _id: Types.ObjectId };
export const Zone = defineModel("Zone", zoneSchema);

// ── Venue (meeting rooms / function spaces used by events) ──────────────────
const venueSchema = new Schema(
  {
    propertyId: { type: ObjectId, ref: "Property", required: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    floor: { type: String, default: null, trim: true, maxlength: 40 },
  },
  baseOptions,
);
venueSchema.index({ propertyId: 1, name: 1 }, { unique: true });
export type VenueDoc = InferSchemaType<typeof venueSchema> & { _id: Types.ObjectId };
export const Venue = defineModel("Venue", venueSchema);
