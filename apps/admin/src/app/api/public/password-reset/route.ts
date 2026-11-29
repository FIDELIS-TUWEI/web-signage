import { resetPasswordSchema } from "@signage/shared";
import { parseJson } from "@/server/http/request";
import { json, publicRoute } from "@/server/http/route";
import { enforceRateLimit, RATE_LIMITS } from "@/server/rate-limit";
import { resetPassword } from "@/server/services/users";

export const POST = publicRoute(async (ctx) => {
  await enforceRateLimit(RATE_LIMITS.oneTimeLinkByIp, ctx.ip);
  return json(await resetPassword(await parseJson(ctx.req, resetPasswordSchema), ctx.ip));
});
