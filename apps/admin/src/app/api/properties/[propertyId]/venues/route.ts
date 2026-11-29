import { createVenueSchema } from "@signage/shared";
import { parseJson } from "@/server/http/request";
import { json, route } from "@/server/http/route";
import { createVenue, listVenues } from "@/server/services/properties";

type P = { propertyId: string };

export const GET = route<P>(
  { permission: "content:read", propertyParam: "propertyId" },
  async (ctx) => json({ items: await listVenues(ctx) }),
);

export const POST = route<P>(
  { permission: "content:write", propertyParam: "propertyId" },
  async (ctx) =>
    json(await createVenue(ctx, await parseJson(ctx.req, createVenueSchema)), { status: 201 }),
);
