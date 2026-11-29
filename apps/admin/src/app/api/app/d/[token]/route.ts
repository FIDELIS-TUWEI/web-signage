import { NextResponse } from "next/server";
import { publicRoute } from "@/server/http/route";
import { enforceRateLimit } from "@/server/rate-limit";
import { resolvePublicLink } from "@/server/releases/releases";

/** QR download: validates the signed, expiring token, then redirects to a 5-minute storage URL. */
export const GET = publicRoute<{ token: string }>(async (ctx) => {
  await enforceRateLimit({ name: "apk:link", limit: 60, windowSec: 15 * 60 }, ctx.ip);
  return NextResponse.redirect(await resolvePublicLink(ctx.params.token, ctx.ip), 302);
});
