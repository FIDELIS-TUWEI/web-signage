import { claimScreenSchema } from "@pulse/shared";
import { parseJson } from "@/server/http/request";
import { json, route } from "@/server/http/route";
import { claimScreen } from "@/server/player/pairing";
import { enforceRateLimit } from "@/server/rate-limit";

/** Pair the screen showing `code` into a zone of this property. */
export const POST = route<{ propertyId: string }>(
  { permission: "screen:manage", propertyParam: "propertyId" },
  async (ctx) => {
    // Codes are 6 digits: throttle guessing.
    await enforceRateLimit({ name: "pair:claim", limit: 20, windowSec: 15 * 60 }, ctx.user.id);
    const input = await parseJson(ctx.req, claimScreenSchema);
    return json(await claimScreen(ctx, input), { status: 201 });
  },
);
