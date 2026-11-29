import { channels, REALTIME_TOKEN_TTL_MS, type RealtimeTokenDTO } from "@pulse/shared";
import { NextResponse } from "next/server";
import { ApiError } from "@/server/http/errors";
import { deviceRoute } from "@/server/player/device-route";
import { createTokenRequest } from "@/server/realtime/ably";

/**
 * Subscribe-only Ably token request for this screen's own channels. A screen
 * can never publish, nor listen to another screen, zone or property.
 */
export const GET = deviceRoute(async ({ screen }) => {
  const list = [
    channels.property(screen.propertyId.toHexString()),
    channels.zone(screen.zoneId.toHexString()),
    channels.screen(screen._id.toHexString()),
  ];
  const capability: Record<string, string[]> = {
    [list[0]!]: ["subscribe"],
    [list[1]!]: ["subscribe"],
    [list[2]!]: ["subscribe", "presence"],
  };
  const tokenRequest = await createTokenRequest(
    channels.screen(screen._id.toHexString()),
    capability,
    REALTIME_TOKEN_TTL_MS,
  );
  if (!tokenRequest)
    throw new ApiError(503, "realtime_unconfigured", "Realtime is not configured; use polling");
  const body: RealtimeTokenDTO = {
    tokenRequest: tokenRequest as unknown as Record<string, unknown>,
    channels: list,
  };
  return NextResponse.json(body);
});
