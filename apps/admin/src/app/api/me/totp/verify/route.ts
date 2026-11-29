import { totpVerifySchema } from "@signage/shared";
import { parseJson } from "@/server/http/request";
import { noContent, route } from "@/server/http/route";
import { confirmTotp } from "@/server/services/account";

export const POST = route({}, async (ctx) => {
  const { code } = await parseJson(ctx.req, totpVerifySchema);
  await confirmTotp(ctx, code);
  return noContent();
});
