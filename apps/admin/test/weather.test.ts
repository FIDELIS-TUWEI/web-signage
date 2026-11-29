import type { Manifest, PropertyWeatherDTO, WeatherDTO } from "@pulse/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as playerWeatherRoute from "@/app/api/player/weather/route";
import * as weatherRoute from "@/app/api/properties/[propertyId]/weather/route";
import * as claimRoute from "@/app/api/properties/[propertyId]/screens/pair/route";
import * as manifestRoute from "@/app/api/player/manifest/route";
import * as pairRoute from "@/app/api/player/pair/route";
import * as pairStatusRoute from "@/app/api/player/pair/status/route";
import { AuditLog, Property, WeatherCache } from "@/server/db/models";
import { call, makeProperty, makeUser, makeZone, signInAs, signOut } from "./helpers";

const LOC = { lat: -1.3192, lon: 36.9278, label: "Nairobi" };

function metBody(temp = 22) {
  const now = Date.now();
  const steps = Array.from({ length: 24 }, (_, i) => ({
    time: new Date(Math.floor(now / 3_600_000) * 3_600_000 + i * 3_600_000).toISOString(),
    data: {
      instant: {
        details: { air_temperature: temp + (i % 5), relative_humidity: 70, wind_speed: 3 },
      },
      next_1_hours: { summary: { symbol_code: "partlycloudy_day" } },
    },
  }));
  return { properties: { meta: { updated_at: new Date(now).toISOString() }, timeseries: steps } };
}

const fetchMock = vi.fn<typeof fetch>();
const respond = (status: number, body?: unknown, headers: Record<string, string> = {}) =>
  fetchMock.mockResolvedValueOnce(
    new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json", ...headers },
    }),
  );

let pid: string;
let token: string;

beforeEach(async () => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  pid = (await makeProperty("voco")).id;
  const zoneId = await makeZone(pid);
  const { code, pollSecret } = (await call(pairRoute.POST, "/x", { method: "POST", body: {} }))
    .json as { code: string; pollSecret: string };
  await signInAs(await makeUser("it_manager", [pid]));
  await call(claimRoute.POST, "/x", {
    method: "POST",
    params: { propertyId: pid },
    body: { code, name: "Lobby", zoneId },
  });
  token = (await call(pairStatusRoute.POST, "/x", { method: "POST", body: { code, pollSecret } }))
    .json.deviceToken as string;
});

afterEach(() => vi.unstubAllGlobals());

const deviceWeather = async () =>
  (
    await call(playerWeatherRoute.GET, "/api/player/weather", {
      headers: { authorization: `Bearer ${token}` },
    })
  ).json.weather as WeatherDTO | null;

const setLocation = (location: typeof LOC | null) =>
  call(weatherRoute.PUT, "/x", { method: "PUT", params: { propertyId: pid }, body: { location } });

describe("weather", () => {
  it("is off until a location is set, and screens learn about it from the manifest", async () => {
    expect(await deviceWeather()).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();

    const auth = { authorization: `Bearer ${token}` };
    const m0 = (await call(manifestRoute.GET, "/api/player/manifest", { headers: auth }))
      .json as unknown as Manifest;
    expect(m0.property.weatherEnabled).toBe(false);

    respond(200, metBody(), { expires: new Date(Date.now() + 30 * 60_000).toUTCString() });
    const res = await setLocation(LOC);
    expect(res.status).toBe(200);
    expect((res.json as unknown as PropertyWeatherDTO).weather?.current.tempC).toBeTypeOf("number");

    const m1 = (await call(manifestRoute.GET, "/api/player/manifest", { headers: auth }))
      .json as unknown as Manifest;
    expect(m1.property.weatherEnabled).toBe(true);
    expect(m1.contentVersion).toBeGreaterThan(m0.contentVersion);
    expect(await AuditLog.exists({ action: "property.weather_location_set" })).not.toBeNull();
  });

  it("asks MET once per location and identifies itself", async () => {
    await Property.updateOne({ _id: pid }, { $set: { weatherLocation: LOC } });
    respond(200, metBody(25), {
      expires: new Date(Date.now() + 30 * 60_000).toUTCString(),
      "last-modified": "Tue, 01 Dec 2026 05:00:00 GMT",
    });
    const w = await deviceWeather();
    expect(w).toMatchObject({ location: "Nairobi", attribution: "Weather: MET Norway" });
    expect(await deviceWeather()).toEqual(w); // served from cache
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toContain("lat=-1.3192&lon=36.9278");
    expect((init?.headers as Record<string, string>)["User-Agent"]).toMatch(
      /^PulseDigitalSignage\/1\.0 /,
    );
  });

  it("revalidates with If-Modified-Since, and serves the last forecast while MET is down", async () => {
    await Property.updateOne({ _id: pid }, { $set: { weatherLocation: LOC } });
    respond(200, metBody(20), { "last-modified": "Tue, 01 Dec 2026 05:00:00 GMT" });
    const first = await deviceWeather();
    const expire = () =>
      WeatherCache.updateOne({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });

    await expire();
    respond(304);
    expect(await deviceWeather()).toEqual(first);
    const headers = fetchMock.mock.calls[1]![1]?.headers as Record<string, string>;
    expect(headers["If-Modified-Since"]).toBe("Tue, 01 Dec 2026 05:00:00 GMT");

    await expire();
    fetchMock.mockRejectedValueOnce(new Error("network down"));
    expect(await deviceWeather()).toEqual(first);

    // Too old to trust → no weather rather than a wrong forecast.
    await WeatherCache.updateOne(
      {},
      { $set: { expiresAt: new Date(0), fetchedAt: new Date(Date.now() - 7 * 3_600_000) } },
    );
    respond(503);
    expect(await deviceWeather()).toBeNull();
  });

  it("only IT managers and above can change the location", async () => {
    await signInAs(await makeUser("content_editor", [pid]));
    expect((await setLocation(LOC)).status).toBe(403);
    expect((await call(weatherRoute.GET, "/x", { params: { propertyId: pid } })).status).toBe(200);
    signOut();
    expect((await setLocation(null)).status).toBe(401);
    await signInAs(await makeUser("it_manager", [pid]));
    expect(
      (
        await call(weatherRoute.PUT, "/x", {
          method: "PUT",
          params: { propertyId: pid },
          body: { location: { lat: 200, lon: 0, label: "x" } },
        })
      ).status,
    ).toBe(400);
  });
});
