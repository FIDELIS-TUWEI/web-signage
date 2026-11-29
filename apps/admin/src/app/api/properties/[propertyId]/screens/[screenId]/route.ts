import { objectId, updateScreenSchema } from "@pulse/shared";
import { parseJson, parseParam } from "@/server/http/request";
import { json, noContent, route } from "@/server/http/route";
import { getScreen, unpairScreen, updateScreen } from "@/server/player/screens";

type P = { propertyId: string; screenId: string };
const scoped = { propertyParam: "propertyId" as const };

export const GET = route<P>({ permission: "screen:read", ...scoped }, async (ctx) =>
  json(await getScreen(ctx, parseParam(ctx.params.screenId, objectId))),
);

export const PATCH = route<P>({ permission: "screen:manage", ...scoped }, async (ctx) =>
  json(
    await updateScreen(
      ctx,
      parseParam(ctx.params.screenId, objectId),
      await parseJson(ctx.req, updateScreenSchema),
    ),
  ),
);

/** Unpair: revokes the device token immediately. */
export const DELETE = route<P>({ permission: "screen:manage", ...scoped }, async (ctx) => {
  await unpairScreen(ctx, parseParam(ctx.params.screenId, objectId));
  return noContent();
});
