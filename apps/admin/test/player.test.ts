import type { Manifest } from "@pulse/shared";
import { beforeEach, describe, expect, it } from "vitest";
import * as forexRoute from "@/app/api/properties/[propertyId]/forex/route";
import * as playlistsRoute from "@/app/api/properties/[propertyId]/playlists/route";
import * as playlistAction from "@/app/api/properties/[propertyId]/playlists/[id]/[action]/route";
import * as previewRoute from "@/app/api/properties/[propertyId]/preview/route";
import * as promosRoute from "@/app/api/properties/[propertyId]/promotions/route";
import * as promoAction from "@/app/api/properties/[propertyId]/promotions/[id]/[action]/route";
import * as screensRoute from "@/app/api/properties/[propertyId]/screens/route";
import * as claimRoute from "@/app/api/properties/[propertyId]/screens/pair/route";
import * as screenRoute from "@/app/api/properties/[propertyId]/screens/[screenId]/route";
import * as manifestRoute from "@/app/api/player/manifest/route";
import * as pairRoute from "@/app/api/player/pair/route";
import * as pairStatusRoute from "@/app/api/player/pair/status/route";
import * as sessionRoute from "@/app/api/player/session/route";
import { AuditLog, Screen } from "@/server/db/models";
import { promoDraft } from "./content-helpers";
import { call, makeProperty, makeUser, makeZone, signInAs, signOut } from "./helpers";

let voco: string;
let argyle: string;
let lobby: string;

beforeEach(async () => {
  voco = (await makeProperty("voco", "voco Nairobi Airport Suites")).id;
  argyle = (await makeProperty("argyle", "Argyle Grand Hotel")).id;
  lobby = await makeZone(voco, "lobby");
});

const device = (token: string) => ({ authorization: `Bearer ${token}` });

/** Run the whole pairing handshake and return the device token. */
async function pairScreen(propertyId = voco, zoneId = lobby, name = "Lobby left") {
  signOut();
  const start = await call(pairRoute.POST, "/x", {
    method: "POST",
    body: { device: { model: "HiDPT", androidVersion: "9", isTv: true } },
  });
  expect(start.status).toBe(201);
  const { code, pollSecret } = start.json as { code: string; pollSecret: string };
  await signInAs(await makeUser("it_manager", [propertyId]));
  const claimed = await call(claimRoute.POST, "/x", {
    method: "POST",
    params: { propertyId },
    body: { code, name, zoneId, orientation: "landscape" },
  });
  expect(claimed.status).toBe(201);
  const status = await call(pairStatusRoute.POST, "/x", {
    method: "POST",
    body: { code, pollSecret },
  });
  expect(status.json.status).toBe("paired");
  return {
    token: status.json.deviceToken as string,
    screenId: claimed.json.id as string,
    code,
    pollSecret,
  };
}

describe("pairing", () => {
  it("pairs a screen and delivers its device token exactly once", async () => {
    const start = await call(pairRoute.POST, "/x", { method: "POST", body: {} });
    const { code, pollSecret, pairUrl } = start.json as {
      code: string;
      pollSecret: string;
      pairUrl: string;
    };
    expect(code).toMatch(/^\d{6}$/);
    expect(pairUrl).toBe(`http://localhost:3000/screens?pair=${code}`);
    expect(
      (await call(pairStatusRoute.POST, "/x", { method: "POST", body: { code, pollSecret } })).json
        .status,
    ).toBe("pending");
    // A wrong poll secret learns nothing.
    expect(
      (
        await call(pairStatusRoute.POST, "/x", {
          method: "POST",
          body: { code, pollSecret: "x".repeat(43) },
        })
      ).json.status,
    ).toBe("expired");

    const { token, screenId, code: c2, pollSecret: s2 } = await pairScreen();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(
      (
        await call(pairStatusRoute.POST, "/x", {
          method: "POST",
          body: { code: c2, pollSecret: s2 },
        })
      ).json.status,
    ).toBe("expired");

    const session = await call(sessionRoute.GET, "/x", { headers: device(token) });
    expect(session.status).toBe(200);
    expect(session.json).toMatchObject({
      screenId,
      screenName: "Lobby left",
      propertyName: "voco Nairobi Airport Suites",
    });
    expect(session.headers.get("x-server-time")).toBeTruthy();
    // Only the hash is stored.
    const stored = await Screen.findById(screenId).select("+deviceTokenHash").lean();
    expect(stored?.deviceTokenHash).not.toBe(token);
    expect(await AuditLog.exists({ action: "screen.pair" })).not.toBeNull();
  });

  it("rejects wrong codes, other properties' zones and non-managers", async () => {
    const { code } = (await call(pairRoute.POST, "/x", { method: "POST", body: {} })).json as {
      code: string;
    };
    await signInAs(await makeUser("content_editor", [voco]));
    expect(
      (
        await call(claimRoute.POST, "/x", {
          method: "POST",
          params: { propertyId: voco },
          body: { code, name: "X screen", zoneId: lobby },
        })
      ).status,
    ).toBe(403);

    await signInAs(await makeUser("it_manager", [voco, argyle]));
    const wrong = code === "000000" ? "111111" : "000000";
    expect(
      (
        await call(claimRoute.POST, "/x", {
          method: "POST",
          params: { propertyId: voco },
          body: { code: wrong, name: "X screen", zoneId: lobby },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await call(claimRoute.POST, "/x", {
          method: "POST",
          params: { propertyId: argyle },
          body: { code, name: "X screen", zoneId: lobby },
        })
      ).status,
    ).toBe(400);

    await signInAs(await makeUser("it_manager", [argyle]));
    expect(
      (
        await call(claimRoute.POST, "/x", {
          method: "POST",
          params: { propertyId: voco },
          body: { code, name: "X screen", zoneId: lobby },
        })
      ).status,
    ).toBe(404);
  });

  it("unpairing revokes the token immediately", async () => {
    const { token, screenId } = await pairScreen();
    const res = await call(screenRoute.DELETE, "/x", {
      method: "DELETE",
      params: { propertyId: voco, screenId },
    });
    expect(res.status).toBe(204);
    const after = await call(manifestRoute.GET, "/x", { headers: device(token) });
    expect(after.status).toBe(401);
    expect(after.json.error?.code).toBe("device_revoked");
    expect(
      (await call(screensRoute.GET, "/x", { params: { propertyId: voco } })).json.items,
    ).toEqual([]);
  });

  it("rejects missing or malformed tokens", async () => {
    expect((await call(manifestRoute.GET, "/x")).status).toBe(401);
    expect(
      (await call(manifestRoute.GET, "/x", { headers: { authorization: "Bearer nope" } })).status,
    ).toBe(401);
    expect((await call(manifestRoute.GET, "/x", { headers: device("a".repeat(43)) })).status).toBe(
      401,
    );
  });

  it("lets two screens be unpaired without index clashes", async () => {
    const a = await pairScreen(voco, lobby, "Screen A");
    const b = await pairScreen(voco, lobby, "Screen B");
    await call(screenRoute.DELETE, "/x", {
      method: "DELETE",
      params: { propertyId: voco, screenId: a.screenId },
    });
    expect(
      (
        await call(screenRoute.DELETE, "/x", {
          method: "DELETE",
          params: { propertyId: voco, screenId: b.screenId },
        })
      ).status,
    ).toBe(204);
  });
});

describe("manifest", () => {
  async function publishContent(propertyId: string, zoneId: string, label: string) {
    await signInAs(await makeUser("content_editor", [propertyId]));
    const promo = (
      await call(promosRoute.POST, "/x", {
        method: "POST",
        params: { propertyId },
        body: promoDraft({ title: `${label} promo`, validFrom: null, validTo: null }),
      })
    ).json.id as string;
    await call(promoAction.POST, "/x", {
      method: "POST",
      params: { propertyId, id: promo, action: "publish" },
      body: {},
    });
    await call(forexRoute.PUT, "/x", {
      method: "PUT",
      params: { propertyId },
      body: { rates: [{ code: "USD", buy: 128, sell: 131 }], publish: true },
    });
    const pl = await call(playlistsRoute.POST, "/x", {
      method: "POST",
      params: { propertyId },
      body: {
        name: `${label} loop`,
        slides: [
          { key: "promo1", template: "promo", promotionId: promo },
          { key: "forex1", template: "forex_board" },
          { key: "clock1", template: "clock" },
        ],
        assignments: [{ targetType: "zone", targetId: zoneId, priority: 1 }],
      },
    });
    await call(playlistAction.POST, "/x", {
      method: "POST",
      params: { propertyId, id: pl.json.id as string, action: "publish" },
      body: {},
    });
    return { promo, playlist: pl.json.id as string };
  }

  it("serves only this screen's published content, with ETag/304", async () => {
    await publishContent(voco, lobby, "voco");
    await publishContent(argyle, await makeZone(argyle, "lobby"), "argyle");
    const { token } = await pairScreen();

    const res = await call(manifestRoute.GET, "/x", { headers: device(token) });
    expect(res.status).toBe(200);
    const m = res.json as unknown as Manifest;
    expect(m.property.name).toBe("voco Nairobi Airport Suites");
    expect(m.screen).toMatchObject({
      name: "Lobby left",
      orientation: "landscape",
      zoneName: "lobby",
    });
    expect(m.playlists.map((p) => p.name)).toEqual(["voco loop"]);
    expect(Object.values(m.promotions).map((p) => p.title)).toEqual(["voco promo"]);
    expect(m.forex?.rates).toEqual([{ code: "USD", buy: 128, sell: 131 }]);
    expect(res.text).not.toContain("argyle");

    const etag = res.headers.get("etag")!;
    const again = await call(manifestRoute.GET, "/x", {
      headers: { ...device(token), "if-none-match": etag },
    });
    expect(again.status).toBe(304);
  });

  it("rebuilds when content is published", async () => {
    const { promo } = await publishContent(voco, lobby, "voco");
    const { token } = await pairScreen();
    const first = await call(manifestRoute.GET, "/x", { headers: device(token) });
    const etag = first.headers.get("etag")!;

    await signInAs(await makeUser("content_editor", [voco]));
    await call(promoAction.POST, "/x", {
      method: "POST",
      params: { propertyId: voco, id: promo, action: "unpublish" },
      body: {},
    });
    const second = await call(manifestRoute.GET, "/x", {
      headers: { ...device(token), "if-none-match": etag },
    });
    expect(second.status).toBe(200);
    expect((second.json as unknown as Manifest).promotions).toEqual({});
    expect((second.json as unknown as Manifest).contentVersion).toBeGreaterThan(
      (first.json as unknown as Manifest).contentVersion,
    );
  });

  it("previews drafts before they are published", async () => {
    await signInAs(await makeUser("content_editor", [voco]));
    await call(playlistsRoute.POST, "/x", {
      method: "POST",
      params: { propertyId: voco },
      body: {
        name: "Draft loop",
        slides: [{ key: "clock1", template: "clock" }],
        assignments: [{ targetType: "zone", targetId: lobby }],
      },
    });
    await signInAs(await makeUser("viewer", [voco]));
    const draft = await call(previewRoute.GET, "/x", {
      params: { propertyId: voco },
      query: { zoneId: lobby, source: "draft" },
    });
    expect(draft.status).toBe(200);
    expect((draft.json as unknown as Manifest).playlists.map((p) => p.name)).toEqual([
      "Draft loop",
    ]);
    const live = await call(previewRoute.GET, "/x", {
      params: { propertyId: voco },
      query: { zoneId: lobby, source: "published" },
    });
    expect((live.json as unknown as Manifest).playlists).toEqual([]);

    await signInAs(await makeUser("viewer", [argyle]));
    expect(
      (
        await call(previewRoute.GET, "/x", {
          params: { propertyId: voco },
          query: { zoneId: lobby },
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await call(previewRoute.GET, "/x", {
          params: { propertyId: argyle },
          query: { zoneId: lobby },
        })
      ).status,
    ).toBe(404);
  });
});

describe("screen management", () => {
  it("renames and moves a screen; editors can view but not change it", async () => {
    const { screenId } = await pairScreen();
    const restaurant = await makeZone(voco, "restaurant");
    const res = await call(screenRoute.PATCH, "/x", {
      method: "PATCH",
      params: { propertyId: voco, screenId },
      body: { name: "Restaurant entrance", zoneId: restaurant, orientation: "portrait" },
    });
    expect(res.json).toMatchObject({
      name: "Restaurant entrance",
      zoneName: "restaurant",
      orientation: "portrait",
    });

    await signInAs(await makeUser("content_editor", [voco]));
    expect((await call(screensRoute.GET, "/x", { params: { propertyId: voco } })).status).toBe(200);
    expect(
      (
        await call(screenRoute.PATCH, "/x", {
          method: "PATCH",
          params: { propertyId: voco, screenId },
          body: { name: "Nope nope" },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await call(screenRoute.DELETE, "/x", {
          method: "DELETE",
          params: { propertyId: voco, screenId },
        })
      ).status,
    ).toBe(403);
  });
});
