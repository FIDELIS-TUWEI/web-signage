import { heartbeatSchema } from "@pulse/shared";
import { NextResponse } from "next/server";
import { parseJson } from "@/server/http/request";
import { recordHeartbeat } from "@/server/player/device-ops";
import { deviceRoute } from "@/server/player/device-route";

/** Every 60s: health telemetry in, pending commands + server content version out. */
export const POST = deviceRoute(async ({ req, screen, ip }) => {
  const input = await parseJson(req, heartbeatSchema);
  return NextResponse.json(await recordHeartbeat(screen, input, ip));
});
