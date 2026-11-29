import { saveForexSchema } from "@pulse/shared";
import { getForexBoard, saveForexBoard } from "@/server/content/forex";
import { parseJson } from "@/server/http/request";
import { json, route } from "@/server/http/route";
import { assertPermission } from "@/server/rbac/scope";

type P = { propertyId: string };

export const GET = route<P>(
  { permission: "content:read", propertyParam: "propertyId" },
  async (ctx) => json(await getForexBoard(ctx)),
);

/** Save the draft rates; with `publish: true` they go live immediately (daily quick update). */
export const PUT = route<P>(
  { permission: "content:write", propertyParam: "propertyId" },
  async (ctx) => {
    const { publish, ...draft } = await parseJson(ctx.req, saveForexSchema);
    if (publish) assertPermission(ctx.user, "content:publish");
    return json(await saveForexBoard(ctx, draft, publish));
  },
);
