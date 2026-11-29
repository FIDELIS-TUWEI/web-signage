import { createPropertySchema } from "@signage/shared";
import { parseJson } from "@/server/http/request";
import { json, route } from "@/server/http/route";
import { createProperty, listProperties } from "@/server/services/properties";

export const GET = route({}, async (ctx) => json({ items: await listProperties(ctx) }));

export const POST = route({ permission: "property:manage" }, async (ctx) =>
  json(await createProperty(ctx, await parseJson(ctx.req, createPropertySchema)), { status: 201 }),
);
