import { objectId, updateMediaSchema } from "@pulse/shared";
import { parseJson, parseParam } from "@/server/http/request";
import { json, noContent, route } from "@/server/http/route";
import { deleteMedia, getMedia, renameMedia } from "@/server/media/media-service";

type P = { propertyId: string; mediaId: string };
const scoped = { propertyParam: "propertyId" as const };

/** Media item plus everywhere it is used. */
export const GET = route<P>({ permission: "media:read", ...scoped }, async (ctx) =>
  json(await getMedia(ctx, parseParam(ctx.params.mediaId, objectId))),
);

export const PATCH = route<P>({ permission: "media:write", ...scoped }, async (ctx) => {
  const { title } = await parseJson(ctx.req, updateMediaSchema);
  return json(await renameMedia(ctx, parseParam(ctx.params.mediaId, objectId), title));
});

/** Refuses (409 with usage list) while any draft or live content uses the file. */
export const DELETE = route<P>({ permission: "media:delete", ...scoped }, async (ctx) => {
  await deleteMedia(ctx, parseParam(ctx.params.mediaId, objectId));
  return noContent();
});
