import { acceptInviteSchema } from "@signage/shared";
import { parseJson } from "@/server/http/request";
import { json, publicRoute } from "@/server/http/route";
import { enforceRateLimit, RATE_LIMITS } from "@/server/rate-limit";
import { acceptInvite } from "@/server/services/users";

export const POST = publicRoute(async (ctx) => {
  await enforceRateLimit(RATE_LIMITS.oneTimeLinkByIp, ctx.ip);
  return json(await acceptInvite(await parseJson(ctx.req, acceptInviteSchema), ctx.ip));
});
