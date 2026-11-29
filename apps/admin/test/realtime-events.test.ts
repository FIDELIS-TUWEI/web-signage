import { beforeEach, describe, expect, it, vi } from "vitest";

const sent = vi.hoisted(
  () => [] as { channel: string; name: string; data: Record<string, unknown> }[],
);
vi.mock("@/server/realtime/ably", () => ({
  publish: vi.fn(
    async (msgs: { channel: string; name: string; data: Record<string, unknown> }[]) => {
      sent.push(...msgs);
    },
  ),
  createTokenRequest: vi.fn(async () => null),
  realtimeConfigured: () => true,
}));

import * as eventsRoute from "@/app/api/properties/[propertyId]/events/route";
import * as eventAction from "@/app/api/properties/[propertyId]/events/[id]/[action]/route";
import * as claimRoute from "@/app/api/properties/[propertyId]/screens/pair/route";
import * as screenRoute from "@/app/api/properties/[propertyId]/screens/[screenId]/route";
import * as manifestRoute from "@/app/api/player/manifest/route";
import * as pairRoute from "@/app/api/player/pair/route";
import * as pairStatusRoute from "@/app/api/player/pair/status/route";
import { eventDraft } from "./content-helpers";
import { call, makeProperty, makeUser, makeZone, signInAs, signOut } from "./helpers";

let voco: string;
let lobby: string;

beforeEach(async () => {
  sent.length = 0;
  voco = (await makeProperty("voco")).id;
  lobby = await makeZone(voco);
});

async function pair() {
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

describe("publish on write", () => {
  it("publishing content notifies every screen of the property and the CMS", async () => {
    await signInAs(await makeUser("content_editor", [voco]));
    const id = (
      await call(eventsRoute.POST, "/x", {
        method: "POST",
        params: { propertyId: voco },
        body: eventDraft(),
      })
    ).json.id as string;
    expect(sent).toEqual([]); // drafts never reach screens
    await call(eventAction.POST, "/x", {
      method: "POST",
      params: { propertyId: voco, id, action: "publish" },
      body: {},
    });

    const toScreens = sent.find((m) => m.channel === `property:${voco}`);
    expect(toScreens).toMatchObject({
      name: "content.updated",
      data: { type: "content.updated", version: 1, scope: `property:${voco}` },
    });
    expect(sent.find((m) => m.channel === `admin:property:${voco}`)).toMatchObject({
      name: "content.updated",
      data: { action: "publish", entityType: "event" },
    });
    // Devices never see who did what.
    expect(JSON.stringify(toScreens)).not.toContain("entityType");
  });

  it("screen edits and unpairing reach that screen only", async () => {
    const { screenId } = await pair();
    sent.length = 0;
    await call(screenRoute.PATCH, "/x", {
      method: "PATCH",
      params: { propertyId: voco, screenId },
      body: { orientation: "portrait" },
    });
    expect(sent.find((m) => m.channel === `screen:${screenId}`)).toMatchObject({
      name: "screen.updated",
    });
    expect(sent.some((m) => m.channel === `property:${voco}`)).toBe(false);

    sent.length = 0;
    await call(screenRoute.DELETE, "/x", {
      method: "DELETE",
      params: { propertyId: voco, screenId },
    });
    expect(sent.find((m) => m.channel === `screen:${screenId}`)).toMatchObject({
      name: "screen.revoked",
    });
  });

  it("tells the CMS when a screen has pulled new content", async () => {
    const { screenId, token } = await pair();
    await signInAs(await makeUser("content_editor", [voco]));
    const id = (
      await call(eventsRoute.POST, "/x", {
        method: "POST",
        params: { propertyId: voco },
        body: eventDraft(),
      })
    ).json.id as string;
    await call(eventAction.POST, "/x", {
      method: "POST",
      params: { propertyId: voco, id, action: "publish" },
      body: {},
    });
    sent.length = 0;
    await call(manifestRoute.GET, "/x", { headers: { authorization: `Bearer ${token}` } });
    expect(sent).toContainEqual(
      expect.objectContaining({
        channel: `admin:property:${voco}`,
        name: "screen.status",
        data: expect.objectContaining({ screenId, reason: "synced", contentVersion: 1 }),
      }),
    );
    sent.length = 0;
    await call(manifestRoute.GET, "/x", { headers: { authorization: `Bearer ${token}` } });
    expect(sent).toEqual([]); // nothing new → no noise
  });
});
