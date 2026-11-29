import { auditQuerySchema } from "@signage/shared";
import { parseQuery } from "@/server/http/request";
import { route } from "@/server/http/route";
import { exportAuditCsv } from "@/server/services/audit-query";

export const GET = route({ permission: "audit:export" }, async (ctx) => {
  const { page: _page, limit: _limit, ...filters } = parseQuery(ctx.req, auditQuerySchema);
  await ctx.audit({
    action: "audit.export",
    entity: { type: "audit" },
    propertyIds: ctx.user.propertyIds,
    meta: filters,
  });
  const encoder = new TextEncoder();
  const rows = exportAuditCsv(ctx.user, filters);
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { value, done } = await rows.next();
      if (done) controller.close();
      else controller.enqueue(encoder.encode(value));
    },
  });
  const stamp = new Date().toISOString().slice(0, 10);
  return new Response(stream, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="audit-log-${stamp}.csv"`,
    },
  });
});
