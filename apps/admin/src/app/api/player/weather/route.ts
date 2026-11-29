import { NextResponse } from "next/server";
import { deviceRoute } from "@/server/player/device-route";
import { propertyWeather } from "@/server/weather/weather";

export const dynamic = "force-dynamic";

/** Forecast for the screen's property; `weather: null` when none is configured or MET is unreachable. */
export const GET = deviceRoute(async ({ screen }) => {
  const { weather } = await propertyWeather(screen.propertyId);
  return NextResponse.json({ weather }, { headers: { "cache-control": "no-store" } });
});
