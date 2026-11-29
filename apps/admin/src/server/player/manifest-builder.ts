import "server-only";
import {
  type AssignmentLevel,
  type Manifest,
  MANIFEST_SCHEMA,
  type ManifestEvent,
  type ManifestMedia,
  type ManifestPlaylist,
  type ManifestPromotion,
  type Slide,
  zonedParts,
} from "@pulse/shared";
import { createHash } from "node:crypto";
import { Types } from "mongoose";
import { normalize } from "../audit/diff";
import {
  ForexBoard,
  Media,
  type MediaDoc,
  Playlist,
  Promotion,
  Property,
  Screen,
  ScreenManifest,
  SignageEvent,
  Venue,
  Zone,
} from "../db/models";
import { ApiError } from "../http/errors";

type Source = "published" | "draft";
const oid = (id: string | Types.ObjectId) => (typeof id === "string" ? new Types.ObjectId(id) : id);
const plain = <T>(v: unknown) => normalize(v ?? null, false) as T;

export interface BuildTarget {
  propertyId: string;
  zoneId: string | null;
  screenId: string | null;
}

/** Events window shipped to screens: running now through 60 days ahead. */
const EVENTS_AHEAD_MS = 60 * 86_400_000;

function toManifestMedia(m: MediaDoc): ManifestMedia {
  return {
    id: m._id.toHexString(),
    kind: m.kind as "image" | "video",
    url: m.renditions?.hd ?? m.url,
    originalUrl: m.url,
    posterUrl: m.renditions?.poster ?? null,
    checksum: m.checksum ?? null,
    bytes: m.bytes,
    width: m.width ?? null,
    height: m.height ?? null,
    durationSec: m.durationSec ?? null,
  };
}

/**
 * Build the fully resolved manifest for a screen (or, for previews, a zone).
 * `source: "draft"` uses unpublished drafts so editors can preview before publishing.
 */
export async function buildManifest(
  target: BuildTarget,
  source: Source,
  now = new Date(),
  opts: { forDevice?: boolean } = {},
): Promise<Manifest> {
  const pid = oid(target.propertyId);
  // The maintenance PIN hash is only ever sent to paired devices, never to CMS previews.
  const property = await Property.findById(pid)
    .select(opts.forDevice ? "+settings.maintenancePinHash" : "")
    .lean();
  if (!property) throw ApiError.notFound();

  const screen = target.screenId
    ? await Screen.findOne({ _id: oid(target.screenId), propertyId: pid }).lean()
    : null;
  const zoneId = screen?.zoneId?.toHexString() ?? target.zoneId;
  const zone = zoneId ? await Zone.findOne({ _id: oid(zoneId), propertyId: pid }).lean() : null;

  // ── Playlists assigned to this property, zone or screen ──
  const field = source === "published" ? "published" : "draft";
  const targets: Record<string, AssignmentLevel> = { [pid.toHexString()]: "property" };
  if (zone) targets[zone._id.toHexString()] = "zone";
  if (screen) targets[screen._id.toHexString()] = "screen";
  const playlistDocs = await Playlist.find({
    propertyId: pid,
    status: { $ne: "archived" },
    ...(source === "published" ? { published: { $ne: null } } : {}),
    [`${field}.assignments.targetId`]: { $in: Object.keys(targets).map(oid) },
  }).lean();

  const playlists: ManifestPlaylist[] = [];
  for (const doc of playlistDocs) {
    const content = plain<{
      name: string;
      slides: Slide[];
      assignments: {
        targetType: AssignmentLevel;
        targetId: string;
        priority: number;
        window: Manifest["playlists"][number]["window"];
      }[];
    }>(doc[field]);
    if (!content) continue;
    for (const a of content.assignments) {
      if (targets[a.targetId] !== a.targetType) continue;
      playlists.push({
        id: doc._id.toHexString(),
        name: content.name,
        priority: a.priority ?? 1,
        level: a.targetType,
        window: a.window ?? null,
        slides: content.slides,
      });
    }
  }
  const slides = playlists.flatMap((p) => p.slides);

  // ── Promotions, events, forex referenced by those slides ──
  const promoIds = [
    ...new Set(slides.flatMap((s) => (s.template === "promo" ? [s.promotionId] : []))),
  ];
  const promoDocs = promoIds.length
    ? await Promotion.find({
        _id: { $in: promoIds.map(oid) },
        propertyId: pid,
        status: { $ne: "archived" },
        ...(source === "published" ? { published: { $ne: null } } : {}),
      }).lean()
    : [];
  const promotions: Record<string, ManifestPromotion> = {};
  for (const d of promoDocs) {
    const c = plain<Omit<ManifestPromotion, "id">>(d[field]);
    if (c) promotions[d._id.toHexString()] = { id: d._id.toHexString(), ...c };
  }

  const wantsEvents = slides.some((s) => s.template === "events_board");
  const events: ManifestEvent[] = [];
  const venues: Record<string, string> = {};
  if (wantsEvents) {
    const venueDocs = await Venue.find({ propertyId: pid }).lean();
    for (const v of venueDocs) venues[v._id.toHexString()] = v.name;
    const eventDocs = await SignageEvent.find({
      propertyId: pid,
      status: { $ne: "archived" },
      ...(source === "published" ? { published: { $ne: null } } : {}),
      [`${field}.endAt`]: { $gte: now },
      [`${field}.startAt`]: { $lte: new Date(now.getTime() + EVENTS_AHEAD_MS) },
    })
      .sort({ [`${field}.startAt`]: 1 })
      .limit(200)
      .lean();
    for (const d of eventDocs) {
      const c = plain<{
        title: string;
        description: string;
        venueId: string | null;
        venueText: string | null;
        startAt: string;
        endAt: string;
        hostName: string | null;
        hostLogoMediaId: string | null;
        imageMediaId: string | null;
        showFrom: string | null;
        showUntil: string | null;
      }>(d[field]);
      if (!c) continue;
      events.push({
        id: d._id.toHexString(),
        title: c.title,
        description: c.description ?? "",
        venue: (c.venueId && venues[c.venueId]) || c.venueText || null,
        startAt: c.startAt,
        endAt: c.endAt,
        hostName: c.hostName ?? null,
        hostLogoMediaId: c.hostLogoMediaId ?? null,
        imageMediaId: c.imageMediaId ?? null,
        showFrom: c.showFrom ?? null,
        showUntil: c.showUntil ?? null,
      });
    }
  }

  let forex: Manifest["forex"] = null;
  if (slides.some((s) => s.template === "forex_board")) {
    const board = await ForexBoard.findOne({ propertyId: pid }).lean();
    const c = board
      ? plain<{ rates: NonNullable<Manifest["forex"]>["rates"]; note: string | null }>(board[field])
      : null;
    if (board && c)
      forex = {
        rates: c.rates,
        note: c.note ?? null,
        updatedAt:
          (source === "published" ? board.publishedAt : board.updatedAt)?.toISOString() ?? null,
      };
  }

  // ── Media referenced anywhere above ──
  const mediaIds = new Set<string>();
  const addMedia = (id: unknown) => typeof id === "string" && id && mediaIds.add(id);
  for (const s of slides) {
    if (s.template === "media") addMedia(s.mediaId);
    if (s.template === "welcome") addMedia(s.options.backgroundMediaId);
  }
  for (const p of Object.values(promotions)) addMedia(p.mediaId);
  for (const e of events) {
    addMedia(e.imageMediaId);
    addMedia(e.hostLogoMediaId);
  }
  if (property.logoMediaId) addMedia(property.logoMediaId.toHexString());
  const mediaDocs = mediaIds.size
    ? await Media.find({
        _id: { $in: [...mediaIds].map(oid) },
        propertyId: pid,
        deletedAt: null,
      }).lean<MediaDoc[]>()
    : [];
  const media = Object.fromEntries(mediaDocs.map((m) => [m._id.toHexString(), toManifestMedia(m)]));

  return {
    schema: MANIFEST_SCHEMA,
    source,
    contentVersion: property.contentVersion ?? 0,
    generatedAt: now.toISOString(),
    property: {
      id: pid.toHexString(),
      name: property.name,
      timezone: property.timezone,
      themeKey: property.themeKey,
      logoMediaId:
        property.logoMediaId && media[property.logoMediaId.toHexString()]
          ? property.logoMediaId.toHexString()
          : null,
      maintenancePinHash: opts.forDevice ? (property.settings?.maintenancePinHash ?? null) : null,
      weatherEnabled: Boolean(property.weatherLocation),
    },
    screen: {
      id: screen?._id.toHexString() ?? null,
      name: screen?.name ?? `Preview · ${zone?.name ?? property.name}`,
      orientation: (screen?.orientation as Manifest["screen"]["orientation"]) ?? "auto",
      zoneId: zone?._id.toHexString() ?? null,
      zoneName: zone?.name ?? null,
      settings: {
        showClock: screen?.settings?.showClock ?? true,
        showWeather: screen?.settings?.showWeather ?? false,
        volume: screen?.settings?.volume ?? 0,
        kioskEnabled: screen?.settings?.kioskEnabled ?? false,
      },
    },
    playlists,
    events,
    promotions,
    forex,
    media,
    venues,
  };
}

/** Stable content hash (ignores generatedAt) used as the HTTP ETag. */
export function manifestEtag(m: Manifest): string {
  const { generatedAt: _g, ...rest } = m;
  return `"${createHash("sha1").update(JSON.stringify(rest)).digest("base64url")}"`;
}

/**
 * Published manifest for a paired screen, served from the per-screen cache
 * while the property contentVersion, the screen record and the calendar day
 * (events roll over) are unchanged.
 */
export async function getScreenManifest(screen: {
  _id: Types.ObjectId;
  propertyId: Types.ObjectId;
  updatedAt: Date;
}) {
  const property = await Property.findById(screen.propertyId, {
    contentVersion: 1,
    timezone: 1,
  }).lean();
  if (!property) throw ApiError.notFound();
  const day = zonedParts(new Date(), property.timezone);
  const cacheKey = `${property.contentVersion}:${screen.updatedAt.getTime()}:${day.year}-${day.month}-${day.day}`;

  const cached = await ScreenManifest.findOne({ screenId: screen._id }).lean();
  if (cached && cached.cacheKey === cacheKey) {
    return { manifest: cached.manifest as Manifest, etag: cached.etag };
  }
  const manifest = await buildManifest(
    {
      propertyId: screen.propertyId.toHexString(),
      zoneId: null,
      screenId: screen._id.toHexString(),
    },
    "published",
    new Date(),
    { forDevice: true },
  );
  const etag = manifestEtag(manifest);
  await ScreenManifest.updateOne(
    { screenId: screen._id },
    {
      $set: {
        propertyId: screen.propertyId,
        version: manifest.contentVersion,
        cacheKey,
        etag,
        manifest,
        builtAt: new Date(),
      },
    },
    { upsert: true },
  );
  return { manifest, etag };
}
