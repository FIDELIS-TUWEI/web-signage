import { objectId, updateVenueSchema } from "@signage/shared";
import { parseJson, parseParam } from "@/server/http/request";
import { json, noContent, route } from "@/server/http/route";
import { deleteVenue, updateVenue } from "@/server/services/properties";

type P = { propertyId: string; venueId: string };

export const PATCH = route<P>(
  { permission: "content:write", propertyParam: "propertyId" },
  async (ctx) =>
    json(
      await updateVenue(
        ctx,
        parseParam(ctx.params.venueId, objectId),
        await parseJson(ctx.req, updateVenueSchema),
      ),
    ),
);

export const DELETE = route<P>(
  { permission: "content:write", propertyParam: "propertyId" },
  async (ctx) => {
    await deleteVenue(ctx, parseParam(ctx.params.venueId, objectId));
    return noContent();
  },
);
