import { z } from "zod";
import { DEFAULT_TIMEZONE, ZONE_KINDS, type ZoneKind } from "../constants";
import type { WeatherLocation } from "../weather";
import { objectId, safeText, slug } from "./common";

export const THEME_KEYS = ["voco", "argyle", "neutral"] as const;
export type ThemeKey = (typeof THEME_KEYS)[number];

export const propertySettingsSchema = z.object({
  forexStaleHours: z.number().int().min(1).max(168).default(24),
});
export type PropertySettings = z.infer<typeof propertySettingsSchema>;

const timezoneSchema = z
  .string()
  .trim()
  .max(64)
  .refine((tz) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  }, "Unknown timezone");

export const createPropertySchema = z.object({
  slug,
  name: z.string().trim().min(2).max(120),
  timezone: timezoneSchema.default(DEFAULT_TIMEZONE),
  themeKey: z.enum(THEME_KEYS).default("neutral"),
  settings: propertySettingsSchema.default({ forexStaleHours: 24 }),
});
export type CreatePropertyInput = z.infer<typeof createPropertySchema>;

export const updatePropertySchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    timezone: timezoneSchema,
    themeKey: z.enum(THEME_KEYS),
    settings: propertySettingsSchema,
    logoMediaId: objectId.nullable(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");
export type UpdatePropertyInput = z.infer<typeof updatePropertySchema>;

export const createZoneSchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug,
  kind: z.enum(ZONE_KINDS),
});
export type CreateZoneInput = z.infer<typeof createZoneSchema>;
export const updateZoneSchema = createZoneSchema
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");

export const createVenueSchema = z.object({
  name: z.string().trim().min(2).max(80),
  floor: safeText(40).optional(),
});
export const updateVenueSchema = createVenueSchema
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");

export interface PropertyDTO {
  id: string;
  slug: string;
  name: string;
  timezone: string;
  themeKey: ThemeKey;
  logoMediaId: string | null;
  contentVersion: number;
  settings: PropertySettings;
  /** Where the weather widget's forecast is for; null = weather off. */
  weatherLocation: WeatherLocation | null;
}

export interface ZoneDTO {
  id: string;
  propertyId: string;
  name: string;
  slug: string;
  kind: ZoneKind;
}

export interface VenueDTO {
  id: string;
  propertyId: string;
  name: string;
  floor: string | null;
}
