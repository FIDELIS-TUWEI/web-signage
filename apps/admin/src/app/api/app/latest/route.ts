import { latestQuerySchema } from "@pulse/shared";
import { NextResponse } from "next/server";
import { parseQuery } from "@/server/http/request";
import { deviceRoute } from "@/server/player/device-route";
import { latestForDevice } from "@/server/releases/releases";

/** Sideload self-update: newest non-withdrawn APK above the screen's versionCode. */
export const GET = deviceRoute(async ({ req }) => {
  const { versionCode } = parseQuery(req, latestQuerySchema);
  return NextResponse.json(await latestForDevice(versionCode));
});
