import "server-only";
import type { CreatePropertyInput, CreateZoneInput, UpdatePropertyInput } from "@signage/shared";
import { Types } from "mongoose";
import { Media, Playlist, Property, Screen, SignageEvent, Venue, Zone } from "../db/models";
import { toPropertyDTO, toVenueDTO, toZoneDTO } from "../dto";
import { ApiError } from "../http/errors";
import type { AuthedContext } from "../http/route";

type Ctx = AuthedContext<Record<string, string>>;
const oid = (id: string) => new Types.ObjectId(id);

// ── Properties ──────────────────────────────────────────────────────────────
export async function listProperties(ctx: Ctx) {
  const docs = await Property.find(ctx.propertyFilter("_id")).sort({ name: 1 }).lean();
  return docs.map(toPropertyDTO);
}

export async function getProperty(ctx: Ctx) {
  const doc = await Property.findById(ctx.propertyId).lean();
  if (!doc) throw ApiError.notFound();
  return toPropertyDTO(doc);
}

export async function createProperty(ctx: Ctx, input: CreatePropertyInput) {
  const doc = await Property.create(input);
  const dto = toPropertyDTO(doc);
  await ctx.audit({
    action: "property.create",
    entity: { type: "property", id: doc._id, label: doc.name },
    propertyId: doc._id,
    after: dto,
  });
  return dto;
}

export async function updateProperty(ctx: Ctx, input: UpdatePropertyInput) {
  const doc = await Property.findById(ctx.propertyId);
  if (!doc) throw ApiError.notFound();
  const before = toPropertyDTO(doc);
  if (input.logoMediaId) {
    const ok = await Media.exists({
      _id: oid(input.logoMediaId),
      propertyId: doc._id,
      deletedAt: null,
    });
    if (!ok) throw ApiError.badRequest("Logo must be an image from this property's media library");
  }
  if (input.name !== undefined) doc.name = input.name;
  if (input.timezone !== undefined) doc.timezone = input.timezone;
  if (input.themeKey !== undefined) doc.themeKey = input.themeKey;
  if (input.logoMediaId !== undefined)
    doc.logoMediaId = input.logoMediaId ? oid(input.logoMediaId) : null;
  if (input.settings) {
    doc.set("settings.forexStaleHours", input.settings.forexStaleHours);
    doc.set("settings.weatherLocation", input.settings.weatherLocation ?? null);
  }
  await doc.save();
  const after = toPropertyDTO(doc);
  await ctx.audit({
    action: "property.update",
    entity: { type: "property", id: doc._id, label: doc.name },
    before,
    after,
  });
  return after;
}

// ── Zones ───────────────────────────────────────────────────────────────────
export async function listZones(ctx: Ctx) {
  const docs = await Zone.find({ propertyId: oid(ctx.propertyId) })
    .sort({ name: 1 })
    .lean();
  return docs.map(toZoneDTO);
}

export async function createZone(ctx: Ctx, input: CreateZoneInput) {
  const doc = await Zone.create({ ...input, propertyId: oid(ctx.propertyId) });
  const dto = toZoneDTO(doc);
  await ctx.audit({
    action: "zone.create",
    entity: { type: "zone", id: doc._id, label: doc.name },
    after: dto,
  });
  return dto;
}

async function loadZone(ctx: Ctx, zoneId: string) {
  const doc = await Zone.findOne({ _id: oid(zoneId), propertyId: oid(ctx.propertyId) });
  if (!doc) throw ApiError.notFound();
  return doc;
}

export async function updateZone(ctx: Ctx, zoneId: string, input: Partial<CreateZoneInput>) {
  const doc = await loadZone(ctx, zoneId);
  const before = toZoneDTO(doc);
  doc.set(input);
  await doc.save();
  const after = toZoneDTO(doc);
  await ctx.audit({
    action: "zone.update",
    entity: { type: "zone", id: doc._id, label: doc.name },
    before,
    after,
  });
  return after;
}

export async function deleteZone(ctx: Ctx, zoneId: string) {
  const doc = await loadZone(ctx, zoneId);
  const screens = await Screen.countDocuments({ zoneId: doc._id, status: "active" });
  if (screens) throw ApiError.conflict(`Move the ${screens} screen(s) in this zone first`);
  const playlists = await Playlist.countDocuments({
    $or: [{ "draft.assignments.targetId": doc._id }, { "published.assignments.targetId": doc._id }],
  });
  if (playlists) throw ApiError.conflict(`${playlists} playlist(s) are assigned to this zone`);
  await doc.deleteOne();
  await ctx.audit({
    action: "zone.delete",
    entity: { type: "zone", id: doc._id, label: doc.name },
    before: toZoneDTO(doc),
  });
}

// ── Venues (meeting rooms) ──────────────────────────────────────────────────
export async function listVenues(ctx: Ctx) {
  const docs = await Venue.find({ propertyId: oid(ctx.propertyId) })
    .sort({ name: 1 })
    .lean();
  return docs.map(toVenueDTO);
}

export async function createVenue(ctx: Ctx, input: { name: string; floor?: string | undefined }) {
  const doc = await Venue.create({
    name: input.name,
    floor: input.floor ?? null,
    propertyId: oid(ctx.propertyId),
  });
  const dto = toVenueDTO(doc);
  await ctx.audit({
    action: "venue.create",
    entity: { type: "venue", id: doc._id, label: doc.name },
    after: dto,
  });
  return dto;
}

async function loadVenue(ctx: Ctx, venueId: string) {
  const doc = await Venue.findOne({ _id: oid(venueId), propertyId: oid(ctx.propertyId) });
  if (!doc) throw ApiError.notFound();
  return doc;
}

export async function updateVenue(
  ctx: Ctx,
  venueId: string,
  input: { name?: string | undefined; floor?: string | undefined },
) {
  const doc = await loadVenue(ctx, venueId);
  const before = toVenueDTO(doc);
  if (input.name !== undefined) doc.name = input.name;
  if (input.floor !== undefined) doc.floor = input.floor || null;
  await doc.save();
  const after = toVenueDTO(doc);
  await ctx.audit({
    action: "venue.update",
    entity: { type: "venue", id: doc._id, label: doc.name },
    before,
    after,
  });
  return after;
}

export async function deleteVenue(ctx: Ctx, venueId: string) {
  const doc = await loadVenue(ctx, venueId);
  const inUse = await SignageEvent.exists({
    status: { $ne: "archived" },
    $or: [{ "draft.venueId": doc._id }, { "published.venueId": doc._id }],
  });
  if (inUse) throw ApiError.conflict("Events still use this venue");
  await doc.deleteOne();
  await ctx.audit({
    action: "venue.delete",
    entity: { type: "venue", id: doc._id, label: doc.name },
    before: toVenueDTO(doc),
  });
}
