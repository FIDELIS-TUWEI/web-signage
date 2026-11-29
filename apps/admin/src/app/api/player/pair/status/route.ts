import { pairStatusSchema } from "@pulse/shared";
import { parseJson } from "@/server/http/request";
import { json, publicRoute } from "@/server/http/route";
import { pairingStatus } from "@/server/player/pairing";
import { enforceRateLimit, RATE_LIMITS } from "@/server/rate-limit";

/** The screen polls until an admin claims its code; the device token is returned once. */
export const POST = publicRoute(async (ctx) => {
  await enforceRateLimit(RATE_LIMITS.pairingPollByIp, ctx.ip);
  const { code, pollSecret } = await parseJson(ctx.req, pairStatusSchema);
  return json(await pairingStatus(code, pollSecret), { headers: { "cache-control": "no-store" } });
});
