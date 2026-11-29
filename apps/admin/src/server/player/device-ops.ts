import "server-only";
import {
  channels,
  type DeviceCommandDTO,
  type HeartbeatPointDTO,
  type HeartbeatResponseDTO,
  REALTIME_EVENTS,
  type ScreenCommand,
  type ScreenCommandDTO,
} from "@pulse/shared";
import { createHash } from "node:crypto";
import { Types } from "mongoose";
import { recordAudit } from "../audit/audit";
import { contentChanged, screenChanged } from "../content/notify";
import { randomToken } from "../crypto";
import {
  Property,
  Screen,
  ScreenCommand as ScreenCommandModel,
  type ScreenDoc,
  ScreenHeartbeat,
  ScreenManifest,
  User,
} from "../db/models";
import { ApiError } from "../http/errors";
import type { AuthedContext } from "../http/route";
import { publish } from "../realtime/ably";
import { ONLINE_WINDOW_MS } from "./screens";

type Ctx = AuthedContext<Record<string, string>>;
const oid = (id: string) => new Types.ObjectId(id);
/** Commands not acknowledged within this window are expired (screen was off). */
const COMMAND_TTL_MS = 60 * 60_000;

const deviceActor = (s: Pick<ScreenDoc, "_id" | "name">) => ({
  type: "device" as const,
  id: s._id.toHexString(),
  label: s.name,
});

// ── Heartbeat ───────────────────────────────────────────────────────────────

export async function recordHeartbeat(
  screen: ScreenDoc,
  input: {
    contentVersion: number | null;
    device: Record<string, unknown>;
    telemetry: Record<string, unknown>;
  },
  ip: string,
): Promise<HeartbeatResponseDTO> {
  const now = new Date();
  const wasOffline =
    !screen.lastSeenAt || now.getTime() - screen.lastSeenAt.getTime() > ONLINE_WINDOW_MS;
  const set: Record<string, unknown> = { lastSeenAt: now, "telemetry.publicIp": ip };
  for (const [k, v] of Object.entries({ ...input.device, ...input.telemetry })) {
    if (v !== undefined) set[`telemetry.${k}`] = v;
  }
  if (input.contentVersion !== null) set.contentVersion = input.contentVersion;
  await Screen.updateOne({ _id: screen._id }, { $set: set }, { timestamps: false });

  // History for diagnostics / the 72-hour memory-growth check (14-day TTL).
  const t = input.telemetry;
  await ScreenHeartbeat.create({
    at: now,
    meta: { screenId: screen._id, propertyId: screen.propertyId },
    contentVersion: input.contentVersion,
    telemetry: {
      appMemoryMb: t.appMemoryMb ?? null,
      availMemoryMb: t.availMemoryMb ?? null,
      freeStorageMb: t.freeStorageMb ?? null,
      uptimeSec: t.uptimeSec ?? null,
      cacheMb: t.cacheMb ?? null,
    },
  });

  if (wasOffline) {
    await publish([
      {
        channel: channels.adminProperty(screen.propertyId.toHexString()),
        name: REALTIME_EVENTS.screenStatus,
        data: { screenId: screen._id.toHexString(), reason: "online" },
      },
    ]);
  }

  // Pending commands ride along on every heartbeat (fallback for missed realtime pushes).
  await ScreenCommandModel.updateMany(
    {
      screenId: screen._id,
      status: { $in: ["pending", "delivered"] },
      createdAt: { $lt: new Date(now.getTime() - COMMAND_TTL_MS) },
    },
    { $set: { status: "expired" } },
  );
  const pending = await ScreenCommandModel.find({
    screenId: screen._id,
    status: { $in: ["pending", "delivered"] },
  })
    .sort({ createdAt: 1 })
    .limit(20)
    .lean();
  if (pending.length) {
    await ScreenCommandModel.updateMany(
      { _id: { $in: pending.map((c) => c._id) }, status: "pending" },
      { $set: { status: "delivered", deliveredAt: now } },
    );
  }
  const property = await Property.findById(screen.propertyId, { contentVersion: 1 }).lean();
  return {
    serverTime: now.toISOString(),
    contentVersion: property?.contentVersion ?? 0,
    commands: pending.map(toDeviceCommand),
  };
}

function toDeviceCommand(c: {
  _id: Types.ObjectId;
  type: string;
  payload?: unknown;
  createdAt?: Date;
}): DeviceCommandDTO {
  return {
    id: c._id.toHexString(),
    type: c.type as ScreenCommand,
    payload: (c.payload as Record<string, unknown> | null) ?? null,
    createdAt: (c.createdAt ?? new Date()).toISOString(),
  };
}

export async function heartbeatHistory(
  ctx: Ctx,
  screenId: string,
  hours: number,
): Promise<HeartbeatPointDTO[]> {
  const screen = await Screen.exists({ _id: oid(screenId), propertyId: oid(ctx.propertyId) });
  if (!screen) throw ApiError.notFound();
  const docs = await ScreenHeartbeat.find({
    "meta.screenId": oid(screenId),
    at: { $gte: new Date(Date.now() - hours * 3_600_000) },
  })
    .sort({ at: 1 })
    .limit(5000)
    .lean();
  return docs.map((d) => ({
    at: d.at.toISOString(),
    appMemoryMb: d.telemetry?.appMemoryMb ?? null,
    availMemoryMb: d.telemetry?.availMemoryMb ?? null,
    freeStorageMb: d.telemetry?.freeStorageMb ?? null,
    contentVersion: d.contentVersion ?? null,
  }));
}

// ── Remote commands ─────────────────────────────────────────────────────────

async function loadScreen(ctx: Ctx, screenId: string) {
  if (!Types.ObjectId.isValid(screenId)) throw ApiError.notFound();
  const s = await Screen.findOne({
    _id: oid(screenId),
    propertyId: oid(ctx.propertyId),
  }).lean<ScreenDoc>();
  if (!s) throw ApiError.notFound();
  return s;
}

export async function issueCommand(
  ctx: Ctx,
  screenId: string,
  input: { type: ScreenCommand; payload?: Record<string, unknown> | undefined },
) {
  const screen = await loadScreen(ctx, screenId);
  if (screen.status !== "active") throw ApiError.conflict("This screen is unpaired");
  const cmd = await ScreenCommandModel.create({
    screenId: screen._id,
    propertyId: screen.propertyId,
    type: input.type,
    payload: input.payload ?? null,
    issuedBy: oid(ctx.user.id),
  });
  const dto = toDeviceCommand(cmd.toObject());
  await publish([
    { channel: channels.screen(screenId), name: REALTIME_EVENTS.command, data: { ...dto } },
  ]);
  await ctx.audit({
    action: "screen.command",
    entity: { type: "screen", id: screen._id, label: screen.name },
    meta: { command: input.type, commandId: dto.id },
  });
  return dto;
}

export async function listCommands(ctx: Ctx, screenId: string): Promise<ScreenCommandDTO[]> {
  const screen = await loadScreen(ctx, screenId);
  const docs = await ScreenCommandModel.find({ screenId: screen._id })
    .sort({ createdAt: -1 })
    .limit(20)
    .lean();
  const names = new Map(
    (
      await User.find(
        { _id: { $in: [...new Set(docs.map((d) => d.issuedBy.toHexString()))].map(oid) } },
        { name: 1 },
      ).lean()
    ).map((u) => [u._id.toHexString(), u.name]),
  );
  return docs.map((d) => ({
    id: d._id.toHexString(),
    type: d.type as ScreenCommand,
    status: d.status as ScreenCommandDTO["status"],
    createdAt: (d.createdAt as Date).toISOString(),
    deliveredAt: d.deliveredAt?.toISOString() ?? null,
    ackedAt: d.ackedAt?.toISOString() ?? null,
    result: (d.result as Record<string, unknown> | null) ?? null,
    issuedByName: names.get(d.issuedBy.toHexString()) ?? null,
  }));
}

/** Device acknowledges a command (only its own; idempotent). */
export async function ackCommand(
  screen: ScreenDoc,
  commandId: string,
  input: { status: "acked" | "failed"; result: Record<string, unknown> | null },
) {
  if (!Types.ObjectId.isValid(commandId)) throw ApiError.notFound();
  const cmd = await ScreenCommandModel.findOneAndUpdate(
    { _id: oid(commandId), screenId: screen._id, status: { $in: ["pending", "delivered"] } },
    { $set: { status: input.status, result: input.result, ackedAt: new Date() } },
    { returnDocument: "after" },
  ).lean();
  if (!cmd) {
    // Already acknowledged (duplicate delivery) or not this screen's → indistinguishable on purpose.
    if (await ScreenCommandModel.exists({ _id: oid(commandId), screenId: screen._id })) return;
    throw ApiError.notFound();
  }
  await recordAudit({
    actor: deviceActor(screen),
    action: input.status === "acked" ? "screen.command_ack" : "screen.command_failed",
    entity: { type: "screen", id: screen._id, label: screen.name },
    propertyId: screen.propertyId,
    meta: { command: cmd.type, commandId },
  });
  await publish([
    {
      channel: channels.adminProperty(screen.propertyId.toHexString()),
      name: REALTIME_EVENTS.screenStatus,
      data: { screenId: screen._id.toHexString(), reason: "command", commandId },
    },
  ]);
}

/** Maintenance menu → "Unpair": the device revokes itself. */
export async function selfUnpair(screen: ScreenDoc) {
  await Screen.updateOne(
    { _id: screen._id },
    { $set: { status: "revoked", revokedAt: new Date() }, $unset: { deviceTokenHash: 1 } },
  );
  await ScreenManifest.deleteOne({ screenId: screen._id });
  await recordAudit({
    actor: deviceActor(screen),
    action: "screen.unpair",
    entity: { type: "screen", id: screen._id, label: screen.name },
    propertyId: screen.propertyId,
    meta: { via: "maintenance_menu" },
  });
  await screenChanged(screen, "revoked");
}

// ── Maintenance PIN ─────────────────────────────────────────────────────────

/** "v1$salt$sha256(salt:pin)" — verifiable offline on the device with SHA-256. */
export function hashMaintenancePin(pin: string, salt = randomToken(12)): string {
  return `v1$${salt}$${createHash("sha256").update(`${salt}:${pin}`).digest("hex")}`;
}

export async function setMaintenancePin(ctx: Ctx, pin: string | null) {
  await Property.updateOne(
    { _id: oid(ctx.propertyId) },
    { $set: { "settings.maintenancePinHash": pin ? hashMaintenancePin(pin) : null } },
  );
  // Screens get the new hash with their next manifest.
  await contentChanged(ctx.propertyId, {
    entityType: "property",
    entityId: ctx.propertyId,
    action: "settings",
  });
  await ctx.audit({
    action: pin ? "property.maintenance_pin_set" : "property.maintenance_pin_cleared",
    entity: { type: "property", id: ctx.propertyId },
  });
  return { set: Boolean(pin) };
}

export async function maintenancePinStatus(ctx: Ctx) {
  const p = await Property.findById(ctx.propertyId).select("+settings.maintenancePinHash").lean();
  return { set: Boolean(p?.settings?.maintenancePinHash) };
}
