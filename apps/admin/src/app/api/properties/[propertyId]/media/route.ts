import { mediaListQuery, registerMediaSchema } from "@pulse/shared";
import { parseJson, parseQuery } from "@/server/http/request";
import { json, route } from "@/server/http/route";
import { listMedia, registerMedia } from "@/server/media/media-service";

type P = { propertyId: string };

export const GET = route<P>(
  { permission: "media:read", propertyParam: "propertyId" },
  async (ctx) => json(await listMedia(ctx, parseQuery(ctx.req, mediaListQuery))),
);

/** Register a file the browser uploaded directly to storage (verified server-side). */
export const POST = route<P>(
  { permission: "media:write", propertyParam: "propertyId" },
  async (ctx) =>
    json(await registerMedia(ctx, await parseJson(ctx.req, registerMediaSchema)), { status: 201 }),
);
