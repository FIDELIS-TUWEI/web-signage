import { previewQuerySchema } from "@pulse/shared";
import { Types } from "mongoose";
import { Screen, Zone } from "@/server/db/models";
import { ApiError } from "@/server/http/errors";
import { parseQuery } from "@/server/http/request";
import { json, route } from "@/server/http/route";
import { buildManifest } from "@/server/player/manifest-builder";

/**
 * Exactly what a zone or screen would play — from drafts (before publishing)
 * or from what is live. Rendered in the CMS with the player's own templates.
 */
export const GET = route<{ propertyId: string }>(
  { permission: "preview:view", propertyParam: "propertyId" },
  async (ctx) => {
    const q = parseQuery(ctx.req, previewQuerySchema);
    const pid = new Types.ObjectId(ctx.propertyId);
    if (
      q.screenId &&
      !(await Screen.exists({ _id: new Types.ObjectId(q.screenId), propertyId: pid }))
    )
      throw ApiError.notFound();
    if (q.zoneId && !(await Zone.exists({ _id: new Types.ObjectId(q.zoneId), propertyId: pid })))
      throw ApiError.notFound();
    const manifest = await buildManifest(
      { propertyId: ctx.propertyId, zoneId: q.zoneId ?? null, screenId: q.screenId ?? null },
      q.source,
    );
    return json(manifest);
  },
);
