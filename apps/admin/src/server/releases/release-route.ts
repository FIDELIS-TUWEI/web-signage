import "server-only";
import type { Permission } from "@pulse/shared";
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { connectDb } from "../db/connect";
import { errorResponse, ApiError } from "../http/errors";
import { clientIp } from "../http/request";
import { route } from "../http/route";
import { CI_ACTOR, isCiRequest, type ReleaseActor } from "./releases";

/**
 * Endpoints callable by the CI pipeline (Bearer RELEASE_UPLOAD_TOKEN) *or* a
 * signed-in user holding `permission`.
 */
export function ciOrUserRoute(
  permission: Permission,
  handler: (req: NextRequest, who: ReleaseActor) => Promise<Response>,
) {
  const asUser = route({ permission }, (ctx) =>
    handler(ctx.req, { actor: ctx.actor, requestId: ctx.requestId, ip: ctx.ip }),
  );
  return async (
    req: NextRequest,
    rc: { params: Promise<Record<string, string>> },
  ): Promise<Response> => {
    if (!isCiRequest(req)) return asUser(req, rc);
    try {
      await connectDb();
      return await handler(req, {
        actor: CI_ACTOR,
        requestId: req.headers.get("x-request-id") ?? randomUUID(),
        ip: clientIp(req),
      });
    } catch (err) {
      if (err instanceof ApiError) return errorResponse(err);
      throw err;
    }
  };
}
