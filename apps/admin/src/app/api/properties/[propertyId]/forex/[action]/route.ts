import { rollbackSchema } from "@pulse/shared";
import { forexAction, forexRevisions } from "@/server/content/forex";
import { ApiError } from "@/server/http/errors";
import { parseJson } from "@/server/http/request";
import { json, route } from "@/server/http/route";
import { assertPermission } from "@/server/rbac/scope";

type P = { propertyId: string; action: string };

export const GET = route<P>(
  { permission: "content:read", propertyParam: "propertyId" },
  async (ctx) => {
    if (ctx.params.action !== "revisions") throw ApiError.notFound();
    return json({ items: await forexRevisions(ctx) });
  },
);

export const POST = route<P>(
  { permission: "content:read", propertyParam: "propertyId" },
  async (ctx) => {
    const action = ctx.params.action;
    if (action === "discard") {
      assertPermission(ctx.user, "content:write");
      return json(await forexAction(ctx, "discard"));
    }
    if (action === "publish" || action === "unpublish") {
      assertPermission(ctx.user, "content:publish");
      return json(await forexAction(ctx, action));
    }
    if (action === "rollback") {
      assertPermission(ctx.user, "content:publish");
      const { version } = await parseJson(ctx.req, rollbackSchema);
      return json(await forexAction(ctx, "rollback", version));
    }
    throw ApiError.notFound();
  },
);
