import "server-only";
import { randomUUID } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { safeEqual } from "../crypto";
import { connectDb } from "../db/connect";
import { env } from "../env";
import { logger } from "../logger";
import { ApiError, errorResponse } from "./errors";

/**
 * Scheduled jobs: `Authorization: Bearer $CRON_SECRET`.
 * Vercel Cron sends this header automatically when CRON_SECRET is set; on
 * Lightsail a system cron / EventBridge rule calls the URL with curl.
 * Without CRON_SECRET the endpoints are disabled (404), never open.
 */
export function cronRoute(handler: () => Promise<unknown>) {
  return async (req: NextRequest): Promise<Response> => {
    const requestId = randomUUID();
    const secret = env().CRON_SECRET;
    if (!secret) return errorResponse(ApiError.notFound());
    const m = /^Bearer (.+)$/.exec(req.headers.get("authorization") ?? "");
    if (!m || !safeEqual(m[1]!, secret)) return errorResponse(ApiError.unauthorized());
    try {
      await connectDb();
      const result = await handler();
      return NextResponse.json(
        { ok: true, result },
        { headers: { "cache-control": "no-store", "x-request-id": requestId } },
      );
    } catch (err) {
      logger.error("cron job failed", { err, requestId, path: req.nextUrl.pathname });
      return NextResponse.json(
        { error: { code: "internal_error", message: "Job failed", details: { requestId } } },
        { status: 500 },
      );
    }
  };
}
