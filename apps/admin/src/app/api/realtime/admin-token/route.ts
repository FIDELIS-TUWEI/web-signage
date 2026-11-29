import { channels, hasGlobalPropertyAccess, type RealtimeTokenDTO } from "@pulse/shared";
import { Property } from "@/server/db/models";
import { json, route } from "@/server/http/route";
import { createTokenRequest } from "@/server/realtime/ably";

/** CMS live updates: subscribe-only access to the admin feed of the user's own properties. */
export const GET = route({ permission: "screen:read" }, async (ctx) => {
  const ids = hasGlobalPropertyAccess(ctx.user.role)
    ? (await Property.find({}, { _id: 1 }).lean()).map((p) => p._id.toHexString())
    : ctx.user.propertyIds;
  const list = ids.map((id) => channels.adminProperty(id));
  const capability = Object.fromEntries(list.map((c) => [c, ["subscribe"]]));
  const tokenRequest = await createTokenRequest(`user:${ctx.user.id}`, capability, 30 * 60_000);
  // Not configured: a normal answer (not an error) so browsers don't log noise; the CMS falls back to polling.
  if (!tokenRequest) return json({ enabled: false });
  const body: RealtimeTokenDTO = {
    tokenRequest: tokenRequest as unknown as Record<string, unknown>,
    channels: list,
  };
  return json(body);
});
