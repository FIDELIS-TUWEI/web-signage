import "server-only";
import { randomUUID } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { sha256 } from "../crypto";
import { connectDb } from "../db/connect";
import { Screen, type ScreenDoc } from "../db/models";
import { ApiError, errorResponse, zodToApiError } from "../http/errors";
import { clientIp } from "../http/request";
import { logger } from "../logger";

export interface DeviceContext {
  req: NextRequest;
  screen: ScreenDoc;
  ip: string;
  requestId: string;
}

const TOKEN_RX = /^Bearer ([A-Za-z0-9_-]{32,128})$/;
/** Avoid a write on every request; heartbeats (Phase 5) carry full telemetry. */
const SEEN_THROTTLE_MS = 30_000;

/**
 * Route handler authenticated by a screen's device token. Tokens are long-lived
 * but revocable: unpairing a screen in the CMS makes every call return 401,
 * and the player goes back to its pairing screen.
 */
export function deviceRoute(handler: (ctx: DeviceContext) => Promise<Response>) {
  return async (req: NextRequest): Promise<Response> => {
    const requestId = req.headers.get("x-request-id") ?? randomUUID();
    try {
      const m = TOKEN_RX.exec(req.headers.get("authorization") ?? "");
      if (!m) throw new ApiError(401, "device_unauthorized", "Missing device token");
      await connectDb();
      const screen = await Screen.findOne({
        deviceTokenHash: sha256(m[1]!),
        status: "active",
      }).lean<ScreenDoc>();
      if (!screen) throw new ApiError(401, "device_revoked", "This screen is no longer paired");

      const ip = clientIp(req);
      if (!screen.lastSeenAt || Date.now() - screen.lastSeenAt.getTime() > SEEN_THROTTLE_MS) {
        await Screen.updateOne(
          { _id: screen._id },
          { $set: { lastSeenAt: new Date(), "telemetry.publicIp": ip } },
          { timestamps: false },
        );
      }
      const res = await handler({ req, screen, ip, requestId });
      res.headers.set("x-request-id", requestId);
      res.headers.set("x-server-time", new Date().toISOString());
      res.headers.set("cache-control", "no-store");
      return res;
    } catch (err) {
      let res: Response;
      if (err instanceof ApiError) res = errorResponse(err);
      else if (err instanceof ZodError) res = errorResponse(zodToApiError(err));
      else {
        logger.error("device api error", { err, requestId });
        res = NextResponse.json(
          { error: { code: "internal_error", message: "Something went wrong" } },
          { status: 500 },
        );
      }
      res.headers.set("x-server-time", new Date().toISOString());
      return res;
    }
  };
}
