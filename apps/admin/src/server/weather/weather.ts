import "server-only";
import {
  type MetCompact,
  type PropertyWeatherDTO,
  summarizeMet,
  type WeatherDTO,
  type WeatherLocation,
} from "@pulse/shared";
import { type Types } from "mongoose";
import { contentChanged } from "../content/notify";
import type { AuthedContext } from "../http/route";
import { Property, WeatherCache } from "../db/models";
import { env } from "../env";
import { ApiError } from "../http/errors";
import { logger } from "../logger";

/**
 * MET Norway Locationforecast 2.0 (https://api.met.no/doc/TermsOfService):
 *  - identify the app in User-Agent
 *  - respect Expires and use If-Modified-Since
 *  - at most 4 decimals in coordinates
 * One cached forecast per location serves every screen and the CMS preview,
 * so traffic to MET stays at roughly one request per location per 30 minutes.
 */
const MET_URL = "https://api.met.no/weatherapi/locationforecast/2.0/compact";
const MIN_TTL_MS = 10 * 60_000;
const MAX_TTL_MS = 2 * 3_600_000;
/** If MET is unreachable, keep serving the last forecast this long. */
const STALE_OK_MS = 6 * 3_600_000;
const PURGE_AFTER_MS = 2 * 24 * 3_600_000;
const TIMEOUT_MS = 5_000;

const keyOf = (l: Pick<WeatherLocation, "lat" | "lon">) =>
  `${l.lat.toFixed(4)},${l.lon.toFixed(4)}`;

function userAgent() {
  const e = env();
  return e.WEATHER_USER_AGENT ?? `PulseDigitalSignage/1.0 ${e.APP_URL}`;
}

function expiryFrom(res: Response, now: number): Date {
  const h = res.headers.get("expires");
  const t = h ? Date.parse(h) : NaN;
  const ttl = Number.isFinite(t) ? t - now : 30 * 60_000;
  return new Date(now + Math.min(MAX_TTL_MS, Math.max(MIN_TTL_MS, ttl)));
}

const inflight = new Map<string, Promise<MetCompact | null>>();

/** Raw forecast for a location: from the cache while fresh, otherwise from MET. */
async function forecast(loc: WeatherLocation, now: Date): Promise<MetCompact | null> {
  const key = keyOf(loc);
  const cached = await WeatherCache.findById(key).lean();
  if (cached && cached.expiresAt > now) return cached.data as MetCompact;

  const running = inflight.get(key);
  if (running) return running;
  const p = (async () => {
    const t = now.getTime();
    try {
      const url = `${MET_URL}?lat=${loc.lat.toFixed(4)}&lon=${loc.lon.toFixed(4)}`;
      const headers: Record<string, string> = {
        "User-Agent": userAgent(),
        Accept: "application/json",
      };
      if (cached?.lastModified) headers["If-Modified-Since"] = cached.lastModified;
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });

      if (res.status === 304 && cached) {
        await WeatherCache.updateOne(
          { _id: key },
          {
            $set: {
              expiresAt: expiryFrom(res, t),
              fetchedAt: now,
              purgeAt: new Date(t + PURGE_AFTER_MS),
            },
          },
        );
        return cached.data as MetCompact;
      }
      if (!res.ok) throw new Error(`MET responded ${res.status}`);
      const data = (await res.json()) as MetCompact;
      await WeatherCache.updateOne(
        { _id: key },
        {
          $set: {
            data,
            expiresAt: expiryFrom(res, t),
            lastModified: res.headers.get("last-modified"),
            fetchedAt: now,
            purgeAt: new Date(t + PURGE_AFTER_MS),
          },
        },
        { upsert: true },
      );
      return data;
    } catch (err) {
      logger.warn("weather fetch failed", { key, err: err instanceof Error ? err.message : err });
      if (cached && t - cached.fetchedAt.getTime() < STALE_OK_MS) return cached.data as MetCompact;
      return null;
    }
  })().finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

export async function weatherFor(
  loc: WeatherLocation | null | undefined,
  timezone: string,
  now = new Date(),
): Promise<WeatherDTO | null> {
  if (!loc) return null;
  const data = await forecast(loc, now);
  return data ? summarizeMet(data, { now, timezone, label: loc.label }) : null;
}

/** Weather for a property (screens and the CMS preview). */
export async function propertyWeather(
  propertyId: string | Types.ObjectId,
): Promise<PropertyWeatherDTO> {
  const p = await Property.findById(propertyId, { weatherLocation: 1, timezone: 1 }).lean();
  if (!p) throw ApiError.notFound();
  const location = p.weatherLocation
    ? { lat: p.weatherLocation.lat, lon: p.weatherLocation.lon, label: p.weatherLocation.label }
    : null;
  return { location, weather: await weatherFor(location, p.timezone) };
}

/** Set or clear a property's forecast location (IT Manager+). Screens re-sync and start/stop weather. */
export async function setWeatherLocation(
  ctx: AuthedContext<{ propertyId: string }>,
  location: WeatherLocation | null,
): Promise<PropertyWeatherDTO> {
  const before = await Property.findById(ctx.propertyId, { weatherLocation: 1 }).lean();
  if (!before) throw ApiError.notFound();
  await Property.updateOne({ _id: before._id }, { $set: { weatherLocation: location } });
  await contentChanged(ctx.propertyId, {
    entityType: "property",
    entityId: ctx.propertyId,
    action: "settings",
  });
  await ctx.audit({
    action: location ? "property.weather_location_set" : "property.weather_location_cleared",
    entity: { type: "property", id: ctx.propertyId },
    before: { weatherLocation: before.weatherLocation ?? null },
    after: { weatherLocation: location },
  });
  return propertyWeather(ctx.propertyId);
}
