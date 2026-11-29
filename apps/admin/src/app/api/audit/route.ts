import { auditQuerySchema } from "@signage/shared";
import { parseQuery } from "@/server/http/request";
import { json, route } from "@/server/http/route";
import { searchAudit } from "@/server/services/audit-query";

export const GET = route({ permission: "audit:read" }, async (ctx) =>
  json(await searchAudit(ctx.user, parseQuery(ctx.req, auditQuerySchema))),
);
