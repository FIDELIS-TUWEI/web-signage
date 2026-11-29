import { objectId } from "@signage/shared";
import { parseParam } from "@/server/http/request";
import { noContent, route } from "@/server/http/route";
import { revokeUserSessions } from "@/server/services/users";

export const DELETE = route<{ userId: string }>({ permission: "user:manage" }, async (ctx) => {
  await revokeUserSessions(ctx, parseParam(ctx.params.userId, objectId));
  return noContent();
});
