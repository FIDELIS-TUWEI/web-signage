import { objectId, updateReleaseSchema } from "@pulse/shared";
import { parseJson, parseParam } from "@/server/http/request";
import { json, route } from "@/server/http/route";
import { updateRelease } from "@/server/releases/releases";

/** Edit notes, mark mandatory, or withdraw a release (withdrawn = never offered to screens). */
export const PATCH = route<{ releaseId: string }>({ permission: "release:manage" }, async (ctx) =>
  json(
    await updateRelease(
      { actor: ctx.actor, requestId: ctx.requestId, ip: ctx.ip },
      parseParam(ctx.params.releaseId, objectId),
      await parseJson(ctx.req, updateReleaseSchema),
    ),
  ),
);
