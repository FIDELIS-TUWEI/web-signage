import { objectId } from "@pulse/shared";
import { z } from "zod";
import { parseParam, parseQuery } from "@/server/http/request";
import { json, route } from "@/server/http/route";
import { heartbeatHistory } from "@/server/player/device-ops";

const query = z.object({ hours: z.coerce.number().int().min(1).max(336).default(24) });

/** Memory / storage history (14-day retention) — e.g. to verify no memory growth over 72h. */
export const GET = route<{ propertyId: string; screenId: string }>(
  { permission: "screen:read", propertyParam: "propertyId" },
  async (ctx) => {
    const { hours } = parseQuery(ctx.req, query);
    return json({
      items: await heartbeatHistory(ctx, parseParam(ctx.params.screenId, objectId), hours),
    });
  },
);
