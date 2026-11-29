import { pairStartSchema } from "@pulse/shared";
import { parseJson } from "@/server/http/request";
import { json, publicRoute } from "@/server/http/route";
import { startPairing } from "@/server/player/pairing";
import { enforceRateLimit, RATE_LIMITS } from "@/server/rate-limit";

/** A new screen asks for a 6-digit pairing code. */
export const POST = publicRoute(async (ctx) => {
  await enforceRateLimit(RATE_LIMITS.pairingByIp, ctx.ip);
  const { device } = await parseJson(ctx.req, pairStartSchema);
  return json(await startPairing(device), { status: 201 });
});
