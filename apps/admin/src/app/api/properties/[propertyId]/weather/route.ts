import { setWeatherLocationSchema } from "@pulse/shared";
import { parseJson } from "@/server/http/request";
import { json, route } from "@/server/http/route";
import { propertyWeather, setWeatherLocation } from "@/server/weather/weather";

type P = { propertyId: string };

/** Current forecast for the property (CMS live preview and settings). */
export const GET = route<P>(
  { permission: "preview:view", propertyParam: "propertyId" },
  async (ctx) => json(await propertyWeather(ctx.propertyId)),
);

/** Set the forecast location, or `{ location: null }` to turn weather off. */
export const PUT = route<P>(
  { permission: "screen:manage", propertyParam: "propertyId" },
  async (ctx) => {
    const { location } = await parseJson(ctx.req, setWeatherLocationSchema);
    return json(await setWeatherLocation(ctx, location));
  },
);
