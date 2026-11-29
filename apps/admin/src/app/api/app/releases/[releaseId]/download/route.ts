import { objectId } from "@pulse/shared";
import { NextResponse } from "next/server";
import { parseParam } from "@/server/http/request";
import { route } from "@/server/http/route";
import { downloadUrl } from "@/server/releases/releases";

export const GET = route<{ releaseId: string }>({ permission: "release:read" }, async (ctx) => {
  const url = await downloadUrl(
    { actor: ctx.actor, requestId: ctx.requestId, ip: ctx.ip },
    parseParam(ctx.params.releaseId, objectId),
  );
  return NextResponse.redirect(url, 302);
});
