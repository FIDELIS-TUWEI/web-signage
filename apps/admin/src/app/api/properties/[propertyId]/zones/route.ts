import { createZoneSchema } from "@signage/shared";
import { parseJson } from "@/server/http/request";
import { json, route } from "@/server/http/route";
import { createZone, listZones } from "@/server/services/properties";

type P = { propertyId: string };

export const GET = route<P>(
  { permission: "screen:read", propertyParam: "propertyId" },
  async (ctx) => json({ items: await listZones(ctx) }),
);

export const POST = route<P>(
  { permission: "zone:manage", propertyParam: "propertyId" },
  async (ctx) =>
    json(await createZone(ctx, await parseJson(ctx.req, createZoneSchema)), { status: 201 }),
);
