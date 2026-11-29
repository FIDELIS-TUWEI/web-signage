import { updatePropertySchema } from "@signage/shared";
import { parseJson } from "@/server/http/request";
import { json, route } from "@/server/http/route";
import { getProperty, updateProperty } from "@/server/services/properties";

type P = { propertyId: string };

export const GET = route<P>({ propertyParam: "propertyId" }, async (ctx) =>
  json(await getProperty(ctx)),
);

export const PATCH = route<P>(
  { permission: "property:manage", propertyParam: "propertyId" },
  async (ctx) => json(await updateProperty(ctx, await parseJson(ctx.req, updatePropertySchema))),
);
