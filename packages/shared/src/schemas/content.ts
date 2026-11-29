import { z } from "zod";
import {
  FOREX_CURRENCIES,
  type ForexCurrency,
  OUTLETS,
  type Outlet,
  type PublishStatus,
  PUBLISH_STATUSES,
  SLIDE_TEMPLATES,
  type SlideTemplate,
} from "../constants";
import { objectId } from "./common";

// ── Primitives ──────────────────────────────────────────────────────────────

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/;

/** Trimmed text with length bounds and no control characters. */
export const text = (max: number, min = 0) =>
  z
    .string()
    .trim()
    .min(min, min ? `Enter at least ${min} characters` : undefined)
    .max(max, `Keep it under ${max} characters`)
    .refine((v) => !CONTROL_CHARS.test(v), "Invalid characters");

const optionalText = (max: number) =>
  text(max)
    .nullish()
    .transform((v) => (v ? v : null));

const isoDateTime = z.iso.datetime({ offset: true, message: "Invalid date" });
const optionalDate = isoDateTime.nullish().transform((v) => v ?? null);
const optionalId = objectId.nullish().transform((v) => v ?? null);
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:mm");

export const timeWindowSchema = z
  .object({
    days: z
      .array(z.number().int().min(0).max(6))
      .max(7)
      .default([])
      .refine((d) => new Set(d).size === d.length, "Duplicate days"),
    startTime: hhmm.nullish().transform((v) => v ?? null),
    endTime: hhmm.nullish().transform((v) => v ?? null),
    from: optionalDate,
    until: optionalDate,
  })
  .refine((w) => !w.from || !w.until || new Date(w.until) > new Date(w.from), {
    message: "End must be after start",
    path: ["until"],
  })
  .refine((w) => !w.startTime || !w.endTime || w.startTime !== w.endTime, {
    message: "Start and end time can't be the same",
    path: ["endTime"],
  });
export type TimeWindowInput = z.input<typeof timeWindowSchema>;
export type TimeWindowValue = z.output<typeof timeWindowSchema>;

const optionalWindow = timeWindowSchema.nullish().transform((v) => v ?? null);

// ── Events ──────────────────────────────────────────────────────────────────
export const eventDraftSchema = z
  .object({
    title: text(150, 2),
    description: text(1000).default(""),
    venueId: optionalId,
    venueText: optionalText(120),
    startAt: isoDateTime,
    endAt: isoDateTime,
    hostName: optionalText(120),
    hostLogoMediaId: optionalId,
    imageMediaId: optionalId,
    showFrom: optionalDate,
    showUntil: optionalDate,
  })
  .refine((e) => new Date(e.endAt) > new Date(e.startAt), {
    message: "End must be after start",
    path: ["endAt"],
  })
  .refine((e) => !e.showFrom || !e.showUntil || new Date(e.showUntil) > new Date(e.showFrom), {
    message: "Must be after 'show from'",
    path: ["showUntil"],
  });
export type EventDraftInput = z.input<typeof eventDraftSchema>;
export type EventDraft = z.output<typeof eventDraftSchema>;

// ── Promotions ──────────────────────────────────────────────────────────────
export const promotionDraftSchema = z
  .object({
    title: text(150, 2),
    details: text(1000).default(""),
    mediaId: optionalId,
    outlet: z.enum(OUTLETS),
    priceText: optionalText(60),
    validFrom: optionalDate,
    validTo: optionalDate,
    terms: optionalText(600),
  })
  .refine((p) => !p.validFrom || !p.validTo || new Date(p.validTo) > new Date(p.validFrom), {
    message: "Must be after 'valid from'",
    path: ["validTo"],
  });
export type PromotionDraftInput = z.input<typeof promotionDraftSchema>;
export type PromotionDraft = z.output<typeof promotionDraftSchema>;

// ── Forex (rates vs KES, set in-house) ──────────────────────────────────────
const rate = z.number({ message: "Enter a number" }).positive("Must be above 0").max(1_000_000);
export const forexRateSchema = z
  .object({ code: z.enum(FOREX_CURRENCIES), buy: rate, sell: rate })
  .refine((r) => r.sell >= r.buy, { message: "Sell must be ≥ buy", path: ["sell"] });

export const forexDraftSchema = z.object({
  rates: z
    .array(forexRateSchema)
    .max(FOREX_CURRENCIES.length)
    .refine(
      (r) => new Set(r.map((x) => x.code)).size === r.length,
      "Each currency can appear once",
    ),
  note: optionalText(200),
});
export type ForexDraftInput = z.input<typeof forexDraftSchema>;
export type ForexDraft = z.output<typeof forexDraftSchema>;

export const saveForexSchema = forexDraftSchema.extend({
  /** Save and publish in one step — the daily quick-update flow. */
  publish: z.boolean().default(false),
});

// ── Media ───────────────────────────────────────────────────────────────────
export const MEDIA_KINDS = ["image", "video"] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];
export const MEDIA_LIMITS = {
  image: { maxBytes: 20 * 1024 * 1024, formats: ["jpg", "jpeg", "png", "webp"], maxPixels: 8000 },
  video: { maxBytes: 300 * 1024 * 1024, formats: ["mp4", "mov", "webm"], maxSeconds: 600 },
} as const;

export const signUploadSchema = z.object({ kind: z.enum(MEDIA_KINDS) });
export const registerMediaSchema = z.object({
  kind: z.enum(MEDIA_KINDS),
  title: text(150, 1),
  publicId: z.string().regex(/^[A-Za-z0-9_\-/]{1,200}$/, "Invalid upload id"),
});
export const updateMediaSchema = z.object({ title: text(150, 1) });
export const mediaListQuery = z.object({
  kind: z.enum(MEDIA_KINDS).optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(48),
});

// ── Playlists ───────────────────────────────────────────────────────────────
const slideBase = {
  key: z.string().regex(/^[A-Za-z0-9_-]{4,40}$/),
  durationSec: z.number().int().min(3).max(600).default(10),
  transition: z.enum(["fade", "slide", "none"]).default("fade"),
  window: optionalWindow,
};

export const slideSchema = z.discriminatedUnion("template", [
  z.object({
    ...slideBase,
    template: z.literal("media"),
    mediaId: objectId,
    options: z
      .object({
        fit: z.enum(["cover", "contain"]).default("cover"),
        /** Videos: play to the end instead of cutting at durationSec. */
        playFull: z.boolean().default(true),
      })
      .default({ fit: "cover", playFull: true }),
  }),
  z.object({
    ...slideBase,
    template: z.literal("promo"),
    promotionId: objectId,
    options: z.object({}).default({}),
  }),
  z.object({
    ...slideBase,
    template: z.literal("events_board"),
    options: z
      .object({
        title: optionalText(80),
        range: z.enum(["today", "next7", "upcoming"]).default("today"),
        venueId: optionalId,
      })
      .default({ title: null, range: "today", venueId: null }),
  }),
  z.object({
    ...slideBase,
    template: z.literal("forex_board"),
    options: z.object({ title: optionalText(80) }).default({ title: null }),
  }),
  z.object({
    ...slideBase,
    template: z.literal("welcome"),
    options: z
      .object({
        heading: text(120, 1).default("Welcome"),
        subheading: optionalText(200),
        backgroundMediaId: optionalId,
      })
      .default({ heading: "Welcome", subheading: null, backgroundMediaId: null }),
  }),
  z.object({
    ...slideBase,
    template: z.literal("clock"),
    options: z.object({ showWeather: z.boolean().default(false) }).default({ showWeather: false }),
  }),
]);
export type SlideInput = z.input<typeof slideSchema>;
export type Slide = z.output<typeof slideSchema>;

export const ASSIGNMENT_TARGETS = ["property", "zone", "screen"] as const;
export const assignmentSchema = z.object({
  targetType: z.enum(ASSIGNMENT_TARGETS),
  targetId: objectId,
  priority: z.number().int().min(1).max(10).default(1),
  window: optionalWindow,
});
export type Assignment = z.output<typeof assignmentSchema>;

export const playlistDraftSchema = z
  .object({
    name: text(150, 2),
    slides: z.array(slideSchema).max(100),
    assignments: z.array(assignmentSchema).max(50).default([]),
  })
  .refine((p) => new Set(p.slides.map((s) => s.key)).size === p.slides.length, {
    message: "Duplicate slide keys",
    path: ["slides"],
  })
  .refine(
    (p) =>
      new Set(p.assignments.map((a) => `${a.targetType}:${a.targetId}`)).size ===
      p.assignments.length,
    { message: "Each target can be assigned once", path: ["assignments"] },
  );
export type PlaylistDraftInput = z.input<typeof playlistDraftSchema>;
export type PlaylistDraft = z.output<typeof playlistDraftSchema>;

// ── Publishing ──────────────────────────────────────────────────────────────
export const PUBLISHABLE_KINDS = ["events", "promotions", "playlists"] as const;
export type PublishableKind = (typeof PUBLISHABLE_KINDS)[number];

export const contentListQuery = z.object({
  status: z.enum(PUBLISH_STATUSES).optional(),
  q: z.string().trim().max(100).optional(),
});
export const rollbackSchema = z.object({ version: z.number().int().min(1).optional() });

// ── DTOs ────────────────────────────────────────────────────────────────────
export interface PublishableDTO<T> {
  id: string;
  propertyId: string;
  status: PublishStatus;
  version: number;
  hasUnpublishedChanges: boolean;
  publishedAt: string | null;
  publishedBy: string | null;
  updatedAt: string;
  draft: T;
  published: T | null;
}

export type EventDTO = PublishableDTO<EventDraft>;
export type PromotionDTO = PublishableDTO<PromotionDraft>;
export type PlaylistDTO = PublishableDTO<PlaylistDraft>;
export interface ForexBoardDTO extends PublishableDTO<ForexDraft> {
  staleAfterHours: number;
  /** True when the published rates are older than the property's threshold (or never published). */
  isStale: boolean;
}

export interface RevisionDTO {
  version: number;
  publishedAt: string;
  publishedBy: string | null;
  publishedByName: string | null;
  kind: "publish" | "rollback";
  rolledBackFrom: number | null;
}

export interface MediaDTO {
  id: string;
  kind: MediaKind;
  title: string;
  url: string;
  renditions: { hd: string | null; sd: string | null; poster: string | null; thumb: string | null };
  mime: string;
  bytes: number;
  width: number | null;
  height: number | null;
  durationSec: number | null;
  usageCount: number;
  createdAt: string;
}

export interface MediaUsage {
  type: "event" | "promotion" | "playlist" | "property";
  id: string;
  label: string;
}

export interface SignedUploadDTO {
  uploadUrl: string;
  fields: Record<string, string>;
  maxBytes: number;
  formats: readonly string[];
}

export interface DashboardDTO {
  counts: {
    eventsLive: number;
    promotionsLive: number;
    playlistsLive: number;
    unpublishedChanges: number;
  };
  expiringSoon: { type: "event" | "promotion"; id: string; title: string; endsAt: string }[];
  forex: {
    lastPublishedAt: string | null;
    isStale: boolean;
    rateCount: number;
    staleAfterHours: number;
  };
  screens: { total: number; online: number };
}

export type { ForexCurrency, Outlet, SlideTemplate };
export { SLIDE_TEMPLATES };
