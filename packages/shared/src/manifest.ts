/**
 * Screen manifest: everything one screen needs to play, fully resolved by the
 * API. Time-based decisions (which playlist, which slides, which events) are
 * made on the device with the functions below, so content switches on time
 * even without a push — and the CMS live preview uses the very same code.
 */
import type { ForexCurrency, Orientation, Outlet } from "./constants";
import { isWithinWindow, type TimeWindow, zonedParts } from "./schedule";
import type { Slide } from "./schemas/content";

export const MANIFEST_SCHEMA = 1;

export interface ManifestMedia {
  id: string;
  kind: "image" | "video";
  /** Player rendition (≤1080p H.264 MP4 or WebP). */
  url: string;
  /** Original upload — fallback if the rendition isn't ready yet. */
  originalUrl: string;
  posterUrl: string | null;
  checksum: string | null;
  bytes: number;
  width: number | null;
  height: number | null;
  durationSec: number | null;
}

export interface ManifestEvent {
  id: string;
  title: string;
  description: string;
  venue: string | null;
  startAt: string;
  endAt: string;
  hostName: string | null;
  hostLogoMediaId: string | null;
  imageMediaId: string | null;
  showFrom: string | null;
  showUntil: string | null;
}

export interface ManifestPromotion {
  id: string;
  title: string;
  details: string;
  outlet: Outlet;
  priceText: string | null;
  mediaId: string | null;
  validFrom: string | null;
  validTo: string | null;
  terms: string | null;
}

export interface ManifestForex {
  rates: { code: ForexCurrency; buy: number; sell: number }[];
  note: string | null;
  updatedAt: string | null;
}

export type AssignmentLevel = "property" | "zone" | "screen";

export interface ManifestPlaylist {
  id: string;
  name: string;
  priority: number;
  level: AssignmentLevel;
  window: TimeWindow | null;
  slides: Slide[];
}

export interface Manifest {
  schema: typeof MANIFEST_SCHEMA;
  source: "published" | "draft";
  contentVersion: number;
  generatedAt: string;
  property: {
    id: string;
    name: string;
    timezone: string;
    themeKey: string;
    logoMediaId: string | null;
    /**
     * Salted SHA-256 of the maintenance-menu PIN ("v1$salt$hex"), so the menu
     * can be unlocked offline. null = no PIN set → menu stays locked.
     */
    maintenancePinHash: string | null;
    /** A forecast location is set; screens fetch /api/player/weather. */
    weatherEnabled: boolean;
  };
  screen: {
    id: string | null;
    name: string;
    orientation: Orientation | "auto";
    zoneId: string | null;
    zoneName: string | null;
    settings: { showClock: boolean; showWeather: boolean; volume: number; kioskEnabled: boolean };
  };
  playlists: ManifestPlaylist[];
  events: ManifestEvent[];
  promotions: Record<string, ManifestPromotion>;
  forex: ManifestForex | null;
  media: Record<string, ManifestMedia>;
  /** venueId → name, for events boards filtered to one venue. */
  venues: Record<string, string>;
}

const LEVEL_RANK: Record<AssignmentLevel, number> = { property: 0, zone: 1, screen: 2 };

/** Highest-priority playlist whose assignment window is open; ties go to the most specific target. */
export function activePlaylist(m: Manifest, now: Date): ManifestPlaylist | null {
  const open = m.playlists.filter((p) => isWithinWindow(p.window, now, m.property.timezone));
  open.sort(
    (a, b) =>
      b.priority - a.priority ||
      LEVEL_RANK[b.level] - LEVEL_RANK[a.level] ||
      a.name.localeCompare(b.name),
  );
  return open[0] ?? null;
}

export type EventsRange = "today" | "next7" | "upcoming";

/**
 * Events visible on an events board right now. Default visibility: from the
 * start of the event's day (property time) until it ends; showFrom/showUntil
 * override either bound.
 */
export function eventsForBoard(
  m: Manifest,
  opts: { range: EventsRange; venueId?: string | null },
  now: Date,
): ManifestEvent[] {
  const tz = m.property.timezone;
  const t = now.getTime();
  const dayKey = (d: Date) => {
    const p = zonedParts(d, tz);
    return p.year * 10000 + p.month * 100 + p.day;
  };
  const todayKey = dayKey(now);
  const horizon = t + 7 * 86_400_000;
  const venueName = opts.venueId ? (m.venues[opts.venueId] ?? null) : null;
  if (opts.venueId && !venueName) return [];

  return m.events
    .filter((e) => {
      const start = new Date(e.startAt);
      const until = new Date(e.showUntil ?? e.endAt).getTime();
      if (t >= until) return false;
      if (venueName && e.venue !== venueName) return false;
      if (e.showFrom) return t >= new Date(e.showFrom).getTime();
      if (opts.range === "today") return dayKey(start) <= todayKey;
      if (opts.range === "next7") return start.getTime() <= horizon;
      return true;
    })
    .sort((a, b) => a.startAt.localeCompare(b.startAt));
}

function promotionLive(p: ManifestPromotion | undefined, t: number): p is ManifestPromotion {
  if (!p) return false;
  if (p.validFrom && t < new Date(p.validFrom).getTime()) return false;
  if (p.validTo && t >= new Date(p.validTo).getTime()) return false;
  return true;
}

export interface PlayableSlide {
  slide: Slide;
  /** Effective on-screen time; videos with playFull use their own length. */
  durationSec: number;
}

/**
 * Slides of the active playlist that can play right now: open schedule
 * window, media present, promotion within its dates, boards with something
 * to show. Returns [] when nothing is playable (the player shows the
 * property's welcome fallback).
 */
export function playableSlides(m: Manifest, now: Date): PlayableSlide[] {
  const playlist = activePlaylist(m, now);
  if (!playlist) return [];
  const tz = m.property.timezone;
  const t = now.getTime();
  const out: PlayableSlide[] = [];
  for (const s of playlist.slides) {
    if (!isWithinWindow(s.window, now, tz)) continue;
    let duration = s.durationSec;
    switch (s.template) {
      case "media": {
        const media = m.media[s.mediaId];
        if (!media) continue;
        if (media.kind === "video" && s.options.playFull && media.durationSec)
          duration = Math.max(3, Math.ceil(media.durationSec));
        break;
      }
      case "promo":
        if (!promotionLive(m.promotions[s.promotionId], t)) continue;
        break;
      case "events_board":
        if (!eventsForBoard(m, { range: s.options.range, venueId: s.options.venueId }, now).length)
          continue;
        break;
      case "forex_board":
        if (!m.forex?.rates.length) continue;
        break;
      default:
        break;
    }
    out.push({ slide: s, durationSec: duration });
  }
  return out;
}

/** All media a manifest may need — what the player pre-downloads. */
export function manifestMediaIds(m: Manifest): string[] {
  return Object.keys(m.media);
}

/**
 * Everything that determines how one slide looks. If this changes between
 * two manifests while the slide is on screen, the player swaps immediately
 * instead of waiting for the next slide boundary.
 */
export function slideFingerprint(m: Manifest, slide: Slide): string {
  const media = (id: string | null | undefined) => (id ? (m.media[id] ?? null) : null);
  const parts: unknown[] = [slide];
  switch (slide.template) {
    case "media":
      parts.push(media(slide.mediaId));
      break;
    case "promo": {
      const p = m.promotions[slide.promotionId] ?? null;
      parts.push(p, media(p?.mediaId));
      break;
    }
    case "events_board":
      parts.push(m.events, m.venues);
      break;
    case "forex_board":
      parts.push(m.forex);
      break;
    case "welcome":
      parts.push(media(slide.options.backgroundMediaId));
      break;
    default:
      break;
  }
  parts.push(m.property.name, m.property.themeKey, media(m.property.logoMediaId));
  return JSON.stringify(parts);
}
