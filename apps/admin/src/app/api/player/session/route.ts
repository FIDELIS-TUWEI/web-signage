import type { PlayerSessionDTO } from "@pulse/shared";
import { NextResponse } from "next/server";
import { Property } from "@/server/db/models";
import { deviceRoute } from "@/server/player/device-route";

export const GET = deviceRoute(async ({ screen }) => {
  const property = await Property.findById(screen.propertyId, { name: 1 }).lean();
  const body: PlayerSessionDTO = {
    screenId: screen._id.toHexString(),
    screenName: screen.name,
    propertyId: screen.propertyId.toHexString(),
    propertyName: property?.name ?? "",
    serverTime: new Date().toISOString(),
  };
  return NextResponse.json(body);
});
