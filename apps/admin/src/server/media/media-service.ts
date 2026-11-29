import "server-only";
import {
  MEDIA_LIMITS,
  type MediaDTO,
  type MediaKind,
  type MediaUsage,
  type Paginated,
} from "@pulse/shared";
import { Types } from "mongoose";
import { Media, type MediaDoc, Playlist, Promotion, Property, SignageEvent } from "../db/models";
import { ApiError } from "../http/errors";
import type { Ctx } from "../content/publishing";
import {
  destroyResource,
  fetchResource,
  mediaFolder,
  renditionUrls,
  signUpload,
} from "./cloudinary";

const oid = (id: string) => new Types.ObjectId(id);
const MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  mp4: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
};

function toMediaDTO(m: MediaDoc, usageCount = 0): MediaDTO {
  return {
    id: m._id.toHexString(),
    kind: m.kind as MediaKind,
    title: m.title,
    url: m.url,
    renditions: {
      hd: m.renditions?.hd ?? null,
      sd: m.renditions?.sd ?? null,
      poster: m.renditions?.poster ?? null,
      thumb: m.renditions?.thumb ?? null,
    },
    mime: m.mime,
    bytes: m.bytes,
    width: m.width ?? null,
    height: m.height ?? null,
    durationSec: m.durationSec ?? null,
    usageCount,
    createdAt: (m as unknown as { createdAt: Date }).createdAt.toISOString(),
  };
}

const live = { status: { $ne: "archived" } };

/**
 * Every place a media item is referenced (drafts and live versions, excluding
 * archived items). Used for usage counts and to block unsafe deletes.
 */
export async function usageIndex(propertyId: string): Promise<Map<string, MediaUsage[]>> {
  const pid = oid(propertyId);
  const [events, promos, playlists, property] = await Promise.all([
    SignageEvent.find({ propertyId: pid, ...live }, { draft: 1, published: 1 }).lean(),
    Promotion.find({ propertyId: pid, ...live }, { draft: 1, published: 1 }).lean(),
    Playlist.find({ propertyId: pid, ...live }, { draft: 1, published: 1 }).lean(),
    Property.findById(pid, { logoMediaId: 1, name: 1 }).lean(),
  ]);
  const map = new Map<string, MediaUsage[]>();
  const add = (mediaId: unknown, usage: MediaUsage) => {
    if (!mediaId) return;
    const k = String(mediaId);
    const list = map.get(k) ?? [];
    if (!list.some((u) => u.type === usage.type && u.id === usage.id)) list.push(usage);
    map.set(k, list);
  };
  for (const e of events) {
    for (const v of [e.draft, e.published]) {
      if (!v) continue;
      const u = { type: "event" as const, id: e._id.toHexString(), label: e.draft.title };
      add(v.imageMediaId, u);
      add(v.hostLogoMediaId, u);
    }
  }
  for (const p of promos) {
    for (const v of [p.draft, p.published])
      if (v) add(v.mediaId, { type: "promotion", id: p._id.toHexString(), label: p.draft.title });
  }
  for (const pl of playlists) {
    for (const v of [pl.draft, pl.published]) {
      if (!v) continue;
      const u = { type: "playlist" as const, id: pl._id.toHexString(), label: pl.draft.name };
      for (const s of v.slides ?? []) {
        add(s.mediaId, u);
        add((s.options as { backgroundMediaId?: unknown } | null)?.backgroundMediaId, u);
      }
    }
  }
  if (property?.logoMediaId)
    add(property.logoMediaId, {
      type: "property",
      id: property._id.toHexString(),
      label: `${property.name} logo`,
    });
  return map;
}

export async function listMedia(
  ctx: Ctx,
  q: { kind?: MediaKind | undefined; q?: string | undefined; page: number; limit: number },
): Promise<Paginated<MediaDTO>> {
  const filter: Record<string, unknown> = { propertyId: oid(ctx.propertyId), deletedAt: null };
  if (q.kind) filter.kind = q.kind;
  if (q.q) filter.title = new RegExp(q.q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
  const [docs, total, usage] = await Promise.all([
    Media.find(filter)
      .sort({ createdAt: -1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .lean<MediaDoc[]>(),
    Media.countDocuments(filter),
    usageIndex(ctx.propertyId),
  ]);
  return {
    items: docs.map((d) => toMediaDTO(d, usage.get(d._id.toHexString())?.length ?? 0)),
    page: q.page,
    limit: q.limit,
    total,
  };
}

async function loadMedia(ctx: Ctx, id: string) {
  if (!Types.ObjectId.isValid(id)) throw ApiError.notFound();
  const doc = await Media.findOne({
    _id: oid(id),
    propertyId: oid(ctx.propertyId),
    deletedAt: null,
  }).lean<MediaDoc>();
  if (!doc) throw ApiError.notFound();
  return doc;
}

export async function getMedia(ctx: Ctx, id: string) {
  const doc = await loadMedia(ctx, id);
  const usage = (await usageIndex(ctx.propertyId)).get(id) ?? [];
  return { media: toMediaDTO(doc, usage.length), usage };
}

export function createUploadSignature(ctx: Ctx, kind: MediaKind) {
  return signUpload(kind, ctx.propertyId);
}

/** Register an asset the browser uploaded directly to Cloudinary, after verifying it server-side. */
export async function registerMedia(
  ctx: Ctx,
  input: { kind: MediaKind; title: string; publicId: string },
) {
  // The signature pins uploads to this property's folder; refuse anything else.
  if (!input.publicId.startsWith(`${mediaFolder(ctx.propertyId)}/`))
    throw ApiError.badRequest("Upload doesn't belong to this property");
  if (await Media.exists({ provider: "cloudinary", providerId: input.publicId, deletedAt: null })) {
    throw ApiError.conflict("This file is already in the library");
  }
  const r = await fetchResource(input.kind, input.publicId);
  if (!r) throw ApiError.badRequest("Upload not found. Try uploading again.");

  const limits = MEDIA_LIMITS[input.kind];
  const reject = async (msg: string) => {
    await destroyResource(input.kind, input.publicId);
    throw ApiError.badRequest(msg);
  };
  if (!(limits.formats as readonly string[]).includes(r.format))
    await reject(`Unsupported format .${r.format}. Use ${limits.formats.join(", ")}.`);
  if (r.bytes > limits.maxBytes)
    await reject(`File is too large (max ${Math.round(limits.maxBytes / 1024 / 1024)} MB).`);
  if (
    input.kind === "image" &&
    Math.max(r.width ?? 0, r.height ?? 0) > MEDIA_LIMITS.image.maxPixels
  ) {
    await reject(`Image is too large (max ${MEDIA_LIMITS.image.maxPixels}px on the longest side).`);
  }
  if (input.kind === "video" && (r.durationSec ?? 0) > MEDIA_LIMITS.video.maxSeconds) {
    await reject(`Video is too long (max ${MEDIA_LIMITS.video.maxSeconds / 60} minutes).`);
  }

  const doc = await Media.create({
    propertyId: oid(ctx.propertyId),
    kind: input.kind,
    title: input.title,
    provider: "cloudinary",
    providerId: r.publicId,
    providerVersion: r.version,
    url: r.secureUrl,
    renditions: renditionUrls(input.kind, r.publicId, r.version),
    mime: MIME[r.format] ?? `${input.kind}/${r.format}`,
    bytes: r.bytes,
    width: r.width,
    height: r.height,
    durationSec: r.durationSec,
    checksum: r.etag,
    uploadedBy: oid(ctx.user.id),
  });
  const dto = toMediaDTO(doc.toObject() as MediaDoc);
  await ctx.audit({
    action: "media.upload",
    entity: { type: "media", id: doc._id, label: doc.title },
    after: { kind: dto.kind, title: dto.title, bytes: dto.bytes, mime: dto.mime },
  });
  return dto;
}

export async function renameMedia(ctx: Ctx, id: string, title: string) {
  const before = await loadMedia(ctx, id);
  await Media.updateOne({ _id: before._id }, { $set: { title } });
  await ctx.audit({
    action: "media.update",
    entity: { type: "media", id: before._id, label: title },
    before: { title: before.title },
    after: { title },
  });
  return getMedia(ctx, id);
}

/** Safe delete: refuses while anything (draft or live) still uses the file. */
export async function deleteMedia(ctx: Ctx, id: string) {
  const doc = await loadMedia(ctx, id);
  const usage = (await usageIndex(ctx.propertyId)).get(id) ?? [];
  if (usage.length) {
    throw ApiError.conflict(`In use by ${usage.length} item(s). Remove it from them first.`, {
      usage,
    });
  }
  await Media.updateOne({ _id: doc._id }, { $set: { deletedAt: new Date() } });
  await destroyResource(doc.kind as MediaKind, doc.providerId);
  await ctx.audit({
    action: "media.delete",
    entity: { type: "media", id: doc._id, label: doc.title },
    before: { title: doc.title, kind: doc.kind, bytes: doc.bytes },
  });
}
