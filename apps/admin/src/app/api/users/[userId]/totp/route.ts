import { objectId } from "@signage/shared";
import { parseParam } from "@/server/http/request";
import { noContent, route } from "@/server/http/route";
import { resetUserTotp } from "@/server/services/users";

/** Turn off a user's two-factor auth (e.g. lost phone). */
export const DELETE = route<{ userId: string }>({ permission: "user:manage" }, async (ctx) => {
  await resetUserTotp(ctx, parseParam(ctx.params.userId, objectId));
  return noContent();
});
