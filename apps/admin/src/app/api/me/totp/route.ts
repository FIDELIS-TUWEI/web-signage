import { totpDisableSchema } from "@signage/shared";
import { parseJson } from "@/server/http/request";
import { json, noContent, route } from "@/server/http/route";
import { startTotp, turnOffTotp } from "@/server/services/account";

/** Begin two-factor setup: returns a QR code for an authenticator app. */
export const POST = route({}, async (ctx) => json(await startTotp(ctx)));

export const DELETE = route({}, async (ctx) => {
  await turnOffTotp(ctx, await parseJson(ctx.req, totpDisableSchema));
  return noContent();
});
