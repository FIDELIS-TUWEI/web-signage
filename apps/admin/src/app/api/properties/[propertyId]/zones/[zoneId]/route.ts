import { objectId, updateZoneSchema } from "@signage/shared";
import { parseJson, parseParam } from "@/server/http/request";
import { json, noContent, route } from "@/server/http/route";
import { deleteZone, updateZone } from "@/server/services/properties";

type P = { propertyId: string; zoneId: string };

export const PATCH = route<P>(
  { permission: "zone:manage", propertyParam: "propertyId" },
  async (ctx) =>
    json(
      await updateZone(
        ctx,
        parseParam(ctx.params.zoneId, objectId),
        await parseJson(ctx.req, updateZoneSchema),
      ),
    ),
);

export const DELETE = route<P>(
  { permission: "zone:manage", propertyParam: "propertyId" },
  async (ctx) => {
    await deleteZone(ctx, parseParam(ctx.params.zoneId, objectId));
    return noContent();
  },
);
