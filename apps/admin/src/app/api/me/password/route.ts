import { changePasswordSchema } from "@signage/shared";
import { parseJson } from "@/server/http/request";
import { noContent, route } from "@/server/http/route";
import { changePassword } from "@/server/services/account";

/** Change own password; signs out every other session. */
export const POST = route({}, async (ctx) => {
  await changePassword(ctx, await parseJson(ctx.req, changePasswordSchema));
  return noContent();
});
