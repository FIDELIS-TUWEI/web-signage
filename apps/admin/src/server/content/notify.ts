import "server-only";
import { channels, REALTIME_EVENTS } from "@pulse/shared";
import type { Types } from "mongoose";
import { Property } from "../db/models";
import { logger } from "../logger";
import { publish } from "../realtime/ably";

export interface ContentChange {
  entityType: string;
  entityId: string | Types.ObjectId;
  action: "publish" | "unpublish" | "rollback" | "archive" | "settings";
}

/**
 * Single hook called after anything that changes what screens show:
 *  1. bump the property's monotonic contentVersion (screens compare against it)
 *  2. push `content.updated` to every screen of the property, and to CMS users
 * Screens then fetch their manifest (ETag → 304 when their own content is
 * unaffected), so a property-wide event costs almost nothing per screen.
 */
export async function contentChanged(
  propertyId: string | Types.ObjectId,
  change: ContentChange,
): Promise<number> {
  const p = await Property.findByIdAndUpdate(
    propertyId,
    { $inc: { contentVersion: 1 } },
    { returnDocument: "after", projection: { contentVersion: 1 } },
  ).lean();
  const version = p?.contentVersion ?? 0;
  const pid = String(propertyId);
  const data = {
    type: REALTIME_EVENTS.contentUpdated,
    version,
    scope: channels.property(pid),
    at: new Date().toISOString(),
  };
  await publish([
    { channel: channels.property(pid), name: REALTIME_EVENTS.contentUpdated, data },
    {
      channel: channels.adminProperty(pid),
      name: REALTIME_EVENTS.contentUpdated,
      data: { ...data, ...change, entityId: String(change.entityId) },
    },
  ]);
  logger.info("content changed", {
    propertyId: pid,
    version,
    ...change,
    entityId: String(change.entityId),
  });
  return version;
}

/** A single screen's own settings changed (name, zone, orientation, volume) or it was unpaired. */
export async function screenChanged(
  screen: { _id: Types.ObjectId; propertyId: Types.ObjectId },
  reason: "updated" | "revoked",
): Promise<void> {
  const sid = screen._id.toHexString();
  const data = {
    type: reason === "revoked" ? REALTIME_EVENTS.screenRevoked : REALTIME_EVENTS.screenUpdated,
    scope: channels.screen(sid),
    at: new Date().toISOString(),
  };
  await publish([
    { channel: channels.screen(sid), name: data.type, data },
    {
      channel: channels.adminProperty(screen.propertyId.toHexString()),
      name: REALTIME_EVENTS.screenStatus,
      data: { screenId: sid, reason },
    },
  ]);
}

/** Tell CMS users a screen just pulled a new manifest version. */
export async function screenSynced(
  screen: { _id: Types.ObjectId; propertyId: Types.ObjectId },
  contentVersion: number,
): Promise<void> {
  await publish([
    {
      channel: channels.adminProperty(screen.propertyId.toHexString()),
      name: REALTIME_EVENTS.screenStatus,
      data: { screenId: screen._id.toHexString(), reason: "synced", contentVersion },
    },
  ]);
}
