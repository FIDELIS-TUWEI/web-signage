import "server-only";
import type { Types } from "mongoose";
import { Property } from "../db/models";
import { logger } from "../logger";

export interface ContentChange {
  entityType: string;
  entityId: string | Types.ObjectId;
  action: "publish" | "unpublish" | "rollback" | "archive";
}

/**
 * Single hook called after anything that changes what screens show.
 * Phase 2: bumps the property's monotonic contentVersion.
 * Phase 3/4 extend this to rebuild affected screen manifests and publish the
 * realtime `content.updated` event — callers don't change.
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
  logger.info("content changed", {
    propertyId: String(propertyId),
    version,
    ...change,
    entityId: String(change.entityId),
  });
  return version;
}
