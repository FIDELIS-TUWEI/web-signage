import { issueCommandSchema, objectId } from "@pulse/shared";
import { parseJson, parseParam } from "@/server/http/request";
import { json, route } from "@/server/http/route";
import { issueCommand, listCommands } from "@/server/player/device-ops";
import { enforceRateLimit } from "@/server/rate-limit";

type P = { propertyId: string; screenId: string };
const scoped = { propertyParam: "propertyId" as const };

export const GET = route<P>({ permission: "screen:read", ...scoped }, async (ctx) =>
  json({ items: await listCommands(ctx, parseParam(ctx.params.screenId, objectId)) }),
);

/** Send a remote command (refresh, reload, clear cache, identify, diagnostics, update check). */
export const POST = route<P>({ permission: "screen:command", ...scoped }, async (ctx) => {
  await enforceRateLimit({ name: "screen:command", limit: 60, windowSec: 15 * 60 }, ctx.user.id);
  const input = await parseJson(ctx.req, issueCommandSchema);
  return json(await issueCommand(ctx, parseParam(ctx.params.screenId, objectId), input), {
    status: 201,
  });
});
