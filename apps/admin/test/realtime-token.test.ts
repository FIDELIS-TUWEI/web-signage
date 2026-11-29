import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as adminToken from "@/app/api/realtime/admin-token/route";
import * as deviceToken from "@/app/api/realtime/token/route";
import * as claimRoute from "@/app/api/properties/[propertyId]/screens/pair/route";
import * as pairRoute from "@/app/api/player/pair/route";
import * as pairStatusRoute from "@/app/api/player/pair/status/route";
import { resetEnvCache } from "@/server/env";
import { resetRealtimeClient } from "@/server/realtime/ably";
import { call, makeProperty, makeUser, makeZone, signInAs, signOut } from "./helpers";

// Token requests are signed locally with the key — no network needed.
const FAKE_KEY = "appId123.keyId456:c2VjcmV0LXNlY3JldC1zZWNyZXQ";

function setKey(key: string | undefined) {
  if (key) process.env.ABLY_API_KEY = key;
  else delete process.env.ABLY_API_KEY;
  resetEnvCache();
  resetRealtimeClient();
}

let voco: string;
let argyle: string;
let lobby: string;

beforeEach(async () => {
  voco = (await makeProperty("voco")).id;
  argyle = (await makeProperty("argyle")).id;
  lobby = await makeZone(voco);
});
afterEach(() => setKey(undefined));

async function pairedToken() {
  signOut();
  const { code, pollSecret } = (await call(pairRoute.POST, "/x", { method: "POST", body: {} }))
    .json as { code: string; pollSecret: string };
  await signInAs(await makeUser("it_manager", [voco]));
  const screenId = (
    await call(claimRoute.POST, "/x", {
      method: "POST",
      params: { propertyId: voco },
      body: { code, name: "Lobby 1", zoneId: lobby },
    })
  ).json.id as string;
  const token = (
    await call(pairStatusRoute.POST, "/x", { method: "POST", body: { code, pollSecret } })
  ).json.deviceToken as string;
  return { screenId, token };
}

describe("device realtime token", () => {
  it("is subscribe-only and limited to the screen's own property, zone and screen", async () => {
    setKey(FAKE_KEY);
    const { screenId, token } = await pairedToken();
    const res = await call(deviceToken.GET, "/x", {
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(200);
    const tr = res.json.tokenRequest as {
      capability: string;
      clientId: string;
      ttl: number;
      keyName: string;
      mac: string;
    };
    expect(JSON.parse(tr.capability)).toEqual({
      [`property:${voco}`]: ["subscribe"],
      [`zone:${lobby}`]: ["subscribe"],
      [`screen:${screenId}`]: ["presence", "subscribe"], // Ably sorts operations
    });
    expect(tr.clientId).toBe(`screen:${screenId}`);
    expect(tr.ttl).toBe(3_600_000);
    expect(tr.keyName).toBe("appId123.keyId456");
    expect(tr.mac).toBeTruthy();
    // The secret never leaves the server.
    expect(res.text).not.toContain("c2VjcmV0");
  });

  it("requires a valid device token", async () => {
    setKey(FAKE_KEY);
    expect((await call(deviceToken.GET, "/x")).status).toBe(401);
  });

  it("returns 503 when realtime isn't configured, so the player falls back to polling", async () => {
    const { token } = await pairedToken();
    const res = await call(deviceToken.GET, "/x", {
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(503);
    expect(res.json.error?.code).toBe("realtime_unconfigured");
  });
});

describe("CMS realtime token", () => {
  it("only covers the admin feed of the user's own properties", async () => {
    setKey(FAKE_KEY);
    await signInAs(await makeUser("content_editor", [voco]));
    const res = await call(adminToken.GET, "/x");
    expect(res.status).toBe(200);
    expect(JSON.parse((res.json.tokenRequest as { capability: string }).capability)).toEqual({
      [`admin:property:${voco}`]: ["subscribe"],
    });

    await signInAs(await makeUser("super_admin"));
    const sa = await call(adminToken.GET, "/x");
    expect(
      Object.keys(JSON.parse((sa.json.tokenRequest as { capability: string }).capability)).sort(),
    ).toEqual([`admin:property:${voco}`, `admin:property:${argyle}`].sort());
  });

  it("answers {enabled:false} (not an error) when realtime isn't configured", async () => {
    await signInAs(await makeUser("viewer", [voco]));
    const res = await call(adminToken.GET, "/x");
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ enabled: false });
  });

  it("requires sign-in", async () => {
    setKey(FAKE_KEY);
    expect((await call(adminToken.GET, "/x")).status).toBe(401);
  });
});
