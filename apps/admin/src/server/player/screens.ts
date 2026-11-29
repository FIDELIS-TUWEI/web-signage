import "server-only";
import type { ScreenDTO, UpdateScreenInput } from "@pulse/shared";
import { Types } from "mongoose";
import { screenChanged } from "../content/notify";
import { Property, Screen, type ScreenDoc, ScreenManifest, Zone } from "../db/models";
import { ApiError } from "../http/errors";
import type { AuthedContext } from "../http/route";

type Ctx = AuthedContext<Record<string, string>>;
const oid = (id: string) => new Types.ObjectId(id);

/** Heartbeats every 60s; two missed = offline. */
export const ONLINE_WINDOW_MS = 2 * 60_000;

export function toScreenDTO(
  s: ScreenDoc | (Record<string, unknown> & ScreenDoc),
  zoneName: string | null,
  propertyContentVersion: number,
): ScreenDTO {
  const t = (s.telemetry ?? {}) as Record<string, unknown>;
  return {
    id: s._id.toHexString(),
    propertyId: s.propertyId.toHexString(),
    zoneId: s.zoneId.toHexString(),
    zoneName,
    name: s.name,
    orientation: (s.orientation ?? "auto") as ScreenDTO["orientation"],
    status: (s.status ?? "active") as ScreenDTO["status"],
    online:
      s.status === "active" &&
      Boolean(s.lastSeenAt && Date.now() - s.lastSeenAt.getTime() < ONLINE_WINDOW_MS),
    lastSeenAt: s.lastSeenAt?.toISOString() ?? null,
    contentVersion: s.contentVersion ?? 0,
    propertyContentVersion,
    settings: {
      showClock: s.settings?.showClock ?? true,
      showWeather: s.settings?.showWeather ?? false,
      volume: s.settings?.volume ?? 0,
      kioskEnabled: s.settings?.kioskEnabled ?? false,
    },
    telemetry: Object.fromEntries(
      Object.entries(t).filter(([, v]) => v !== null && v !== undefined),
    ) as ScreenDTO["telemetry"],
    pairedAt: (s as { pairedAt?: Date | null }).pairedAt?.toISOString() ?? null,
  };
}

async function context(propertyId: string) {
  const [zones, property] = await Promise.all([
    Zone.find({ propertyId: oid(propertyId) }, { name: 1 }).lean(),
    Property.findById(propertyId, { contentVersion: 1 }).lean(),
  ]);
  return {
    zoneNames: new Map(zones.map((z) => [z._id.toHexString(), z.name])),
    version: property?.contentVersion ?? 0,
  };
}

export async function listScreens(ctx: Ctx, opts: { includeRevoked?: boolean } = {}) {
  const filter: Record<string, unknown> = { propertyId: oid(ctx.propertyId) };
  if (!opts.includeRevoked) filter.status = "active";
  const [docs, c] = await Promise.all([
    Screen.find(filter).sort({ name: 1 }).lean<ScreenDoc[]>(),
    context(ctx.propertyId),
  ]);
  return docs.map((d) =>
    toScreenDTO(d, c.zoneNames.get(d.zoneId.toHexString()) ?? null, c.version),
  );
}

async function load(ctx: Ctx, id: string) {
  if (!Types.ObjectId.isValid(id)) throw ApiError.notFound();
  const doc = await Screen.findOne({
    _id: oid(id),
    propertyId: oid(ctx.propertyId),
  }).lean<ScreenDoc>();
  if (!doc) throw ApiError.notFound();
  return doc;
}

export async function getScreen(ctx: Ctx, id: string) {
  const [doc, c] = await Promise.all([load(ctx, id), context(ctx.propertyId)]);
  return toScreenDTO(doc, c.zoneNames.get(doc.zoneId.toHexString()) ?? null, c.version);
}

export async function updateScreen(ctx: Ctx, id: string, input: UpdateScreenInput) {
  const before = await load(ctx, id);
  if (before.status !== "active") throw ApiError.conflict("This screen is unpaired");
  const set: Record<string, unknown> = {};
  if (input.name) set.name = input.name;
  if (input.orientation) set.orientation = input.orientation;
  if (input.zoneId) {
    if (!(await Zone.exists({ _id: oid(input.zoneId), propertyId: oid(ctx.propertyId) })))
      throw ApiError.badRequest("Choose a zone in this property");
    set.zoneId = oid(input.zoneId);
  }
  for (const [k, v] of Object.entries(input.settings ?? {})) set[`settings.${k}`] = v;
  // updatedAt is part of the manifest cache key, so the screen picks up changes on its next sync.
  await Screen.updateOne({ _id: before._id }, { $set: set });
  await screenChanged(before, "updated");
  const after = await getScreen(ctx, id);
  await ctx.audit({
    action: "screen.update",
    entity: { type: "screen", id: before._id, label: after.name },
    before: {
      name: before.name,
      zoneId: before.zoneId,
      orientation: before.orientation,
      settings: before.settings,
    },
    after: {
      name: after.name,
      zoneId: after.zoneId,
      orientation: after.orientation,
      settings: after.settings,
    },
  });
  return after;
}

/** Unpair: revoke the device token immediately. The screen returns to its pairing code. */
export async function unpairScreen(ctx: Ctx, id: string) {
  const doc = await load(ctx, id);
  if (doc.status === "revoked") return;
  await Screen.updateOne(
    { _id: doc._id },
    { $set: { status: "revoked", revokedAt: new Date() }, $unset: { deviceTokenHash: 1 } },
  );
  await ScreenManifest.deleteOne({ screenId: doc._id });
  await screenChanged(doc, "revoked");
  await ctx.audit({
    action: "screen.unpair",
    entity: { type: "screen", id: doc._id, label: doc.name },
  });
}
