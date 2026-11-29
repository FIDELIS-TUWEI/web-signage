import { objectId } from "@pulse/shared";
import { parseParam } from "@/server/http/request";
import { json, route } from "@/server/http/route";
import { createPublicLink } from "@/server/releases/releases";

/** 30-minute signed link for the QR code — opens in Chrome on the screen without signing in. */
export const POST = route<{ releaseId: string }>({ permission: "release:read" }, async (ctx) =>
  json(
    await createPublicLink(
      { actor: ctx.actor, requestId: ctx.requestId, ip: ctx.ip },
      parseParam(ctx.params.releaseId, objectId),
    ),
  ),
);
