import { NextResponse } from "next/server";
import { selfUnpair } from "@/server/player/device-ops";
import { deviceRoute } from "@/server/player/device-route";

/** Maintenance menu → Unpair this screen (revokes its own token). */
export const POST = deviceRoute(async ({ screen }) => {
  await selfUnpair(screen);
  return new NextResponse(null, { status: 204 });
});
