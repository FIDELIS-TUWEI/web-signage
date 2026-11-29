import { beforeEach, describe, expect, it } from "vitest";
import * as dashboardRoute from "@/app/api/properties/[propertyId]/dashboard/route";
import * as eventsRoute from "@/app/api/properties/[propertyId]/events/route";
import * as eventRoute from "@/app/api/properties/[propertyId]/events/[id]/route";
import * as eventAction from "@/app/api/properties/[propertyId]/events/[id]/[action]/route";
import * as forexRoute from "@/app/api/properties/[propertyId]/forex/route";
import * as forexAction from "@/app/api/properties/[propertyId]/forex/[action]/route";
import * as playlistsRoute from "@/app/api/properties/[propertyId]/playlists/route";
import * as promosRoute from "@/app/api/properties/[propertyId]/promotions/route";
import { AuditLog, ForexBoard, Property, Revision } from "@/server/db/models";
import { eventDraft, makeMedia, makeVenue, promoDraft } from "./content-helpers";
import { call, makeProperty, makeUser, makeZone, signInAs } from "./helpers";

let voco: string;
let argyle: string;

beforeEach(async () => {
  voco = (await makeProperty("voco")).id;
  argyle = (await makeProperty("argyle")).id;
});

const P = (propertyId: string, extra: Record<string, string> = {}) => ({ propertyId, ...extra });
const post = (h: typeof eventsRoute.POST, params: Record<string, string>, body?: unknown) =>
  call(h, "/x", { method: "POST", params, body: body ?? {} });

async function contentVersion(propertyId: string) {
  return (await Property.findById(propertyId).lean())!.contentVersion;
}

describe("draft → publish → rollback lifecycle", () => {
  beforeEach(async () => {
    await signInAs(await makeUser("content_editor", [voco]));
  });

  it("only publishing makes content live and bumps the property contentVersion", async () => {
    const created = await post(eventsRoute.POST, P(voco), eventDraft());
    expect(created.status).toBe(201);
    expect(created.json).toMatchObject({
      status: "draft",
      version: 0,
      published: null,
      hasUnpublishedChanges: true,
    });
    const id = created.json.id as string;
    expect(await contentVersion(voco)).toBe(0);

    const pub = await post(eventAction.POST, P(voco, { id, action: "publish" }));
    expect(pub.status).toBe(200);
    expect(pub.json).toMatchObject({
      status: "published",
      version: 1,
      hasUnpublishedChanges: false,
    });
    expect((pub.json.published as { title: string }).title).toBe("Safaricom Leadership Summit");
    expect(await contentVersion(voco)).toBe(1);
    expect(await Revision.countDocuments({ entityId: id })).toBe(1);
    expect(await AuditLog.exists({ action: "event.publish", "entity.id": id })).not.toBeNull();
  });

  it("editing a live item changes only the draft until re-published", async () => {
    const id = (await post(eventsRoute.POST, P(voco), eventDraft())).json.id as string;
    await post(eventAction.POST, P(voco, { id, action: "publish" }));
    const edited = await call(eventRoute.PATCH, "/x", {
      method: "PATCH",
      params: P(voco, { id }),
      body: eventDraft({ title: "Renamed summit" }),
    });
    expect(edited.status).toBe(200);
    expect(edited.json).toMatchObject({ status: "published", hasUnpublishedChanges: true });
    expect((edited.json.published as { title: string }).title).toBe("Safaricom Leadership Summit");
    expect((edited.json.draft as { title: string }).title).toBe("Renamed summit");
    expect(await contentVersion(voco)).toBe(1); // drafts don't touch screens
  });

  it("rolls back to the previous version in one click", async () => {
    const id = (await post(eventsRoute.POST, P(voco), eventDraft({ title: "Version one" }))).json
      .id as string;
    await post(eventAction.POST, P(voco, { id, action: "publish" }));
    await call(eventRoute.PATCH, "/x", {
      method: "PATCH",
      params: P(voco, { id }),
      body: eventDraft({ title: "Version two" }),
    });
    await post(eventAction.POST, P(voco, { id, action: "publish" }));

    const rb = await post(eventAction.POST, P(voco, { id, action: "rollback" }));
    expect(rb.status).toBe(200);
    expect(rb.json.version).toBe(3);
    expect((rb.json.published as { title: string }).title).toBe("Version one");
    expect((rb.json.draft as { title: string }).title).toBe("Version one");

    const revs = await call(eventAction.GET, "/x", {
      params: P(voco, { id, action: "revisions" }),
    });
    expect(
      (revs.json.items as { version: number; kind: string; rolledBackFrom: number | null }[])[0],
    ).toMatchObject({
      version: 3,
      kind: "rollback",
      rolledBackFrom: 1,
    });
    expect(await contentVersion(voco)).toBe(3);
  });

  it("discard, unpublish and archive", async () => {
    const id = (await post(eventsRoute.POST, P(voco), eventDraft())).json.id as string;
    expect((await post(eventAction.POST, P(voco, { id, action: "discard" }))).status).toBe(409); // nothing live yet
    await post(eventAction.POST, P(voco, { id, action: "publish" }));
    await call(eventRoute.PATCH, "/x", {
      method: "PATCH",
      params: P(voco, { id }),
      body: eventDraft({ title: "Oops" }),
    });
    const discarded = await post(eventAction.POST, P(voco, { id, action: "discard" }));
    expect((discarded.json.draft as { title: string }).title).toBe("Safaricom Leadership Summit");

    const off = await post(eventAction.POST, P(voco, { id, action: "unpublish" }));
    expect(off.json).toMatchObject({ status: "draft", published: null });

    const archived = await call(eventRoute.DELETE, "/x", {
      method: "DELETE",
      params: P(voco, { id }),
    });
    expect(archived.json.status).toBe("archived");
    const list = await call(eventsRoute.GET, "/x", { params: P(voco) });
    expect(list.json.items).toEqual([]);
    expect(
      (
        await call(eventRoute.PATCH, "/x", {
          method: "PATCH",
          params: P(voco, { id }),
          body: eventDraft(),
        })
      ).status,
    ).toBe(409);
  });
});

describe("validation", () => {
  beforeEach(async () => {
    await signInAs(await makeUser("content_editor", [voco, argyle]));
  });

  it("rejects bad dates", async () => {
    const bad = await post(
      eventsRoute.POST,
      P(voco),
      eventDraft({ endAt: "2026-12-09T00:00:00.000Z" }),
    );
    expect(bad.status).toBe(400);
    expect(
      (await post(promosRoute.POST, P(voco), promoDraft({ validTo: "2026-11-01T00:00:00.000Z" })))
        .status,
    ).toBe(400);
  });

  it("refuses references to another property's venues or media", async () => {
    const argyleVenue = await makeVenue(argyle);
    const argyleImage = await makeMedia(argyle, "image");
    expect(
      (await post(eventsRoute.POST, P(voco), eventDraft({ venueId: argyleVenue }))).status,
    ).toBe(400);
    expect(
      (await post(eventsRoute.POST, P(voco), eventDraft({ imageMediaId: argyleImage }))).status,
    ).toBe(400);
    expect(
      (await post(eventsRoute.POST, P(voco), eventDraft({ venueId: await makeVenue(voco) })))
        .status,
    ).toBe(201);
  });

  it("requires images (not videos) for event artwork", async () => {
    const video = await makeMedia(voco, "video");
    expect(
      (await post(eventsRoute.POST, P(voco), eventDraft({ imageMediaId: video }))).status,
    ).toBe(400);
  });

  it("validates playlist slides and assignments", async () => {
    const zone = await makeZone(voco);
    const argyleZone = await makeZone(argyle);
    const image = await makeMedia(voco);
    const ok = await post(playlistsRoute.POST, P(voco), {
      name: "Lobby loop",
      slides: [
        { key: "s1abc", template: "media", mediaId: image, durationSec: 8 },
        { key: "s2abc", template: "forex_board" },
        { key: "s3abc", template: "events_board", options: { range: "today" } },
      ],
      assignments: [{ targetType: "zone", targetId: zone, priority: 2 }],
    });
    expect(ok.status).toBe(201);
    expect((ok.json.draft as { slides: unknown[] }).slides).toHaveLength(3);

    const otherZone = await post(playlistsRoute.POST, P(voco), {
      name: "Bad",
      slides: [],
      assignments: [{ targetType: "zone", targetId: argyleZone }],
    });
    expect(otherZone.status).toBe(400);

    const otherProperty = await post(playlistsRoute.POST, P(voco), {
      name: "Bad",
      slides: [],
      assignments: [{ targetType: "property", targetId: argyle }],
    });
    expect(otherProperty.status).toBe(400);

    const dupKeys = await post(playlistsRoute.POST, P(voco), {
      name: "Bad",
      slides: [
        { key: "same1", template: "clock" },
        { key: "same1", template: "clock" },
      ],
    });
    expect(dupKeys.status).toBe(400);

    const missingMedia = await post(playlistsRoute.POST, P(voco), {
      name: "Bad",
      slides: [{ key: "s1abc", template: "media" }],
    });
    expect(missingMedia.status).toBe(400);
  });
});

describe("content RBAC", () => {
  it("viewers can read but never write or publish", async () => {
    await signInAs(await makeUser("content_editor", [voco]));
    const id = (await post(eventsRoute.POST, P(voco), eventDraft())).json.id as string;
    await signInAs(await makeUser("viewer", [voco]));
    expect((await call(eventsRoute.GET, "/x", { params: P(voco) })).status).toBe(200);
    expect((await post(eventsRoute.POST, P(voco), eventDraft())).status).toBe(403);
    expect(
      (
        await call(eventRoute.PATCH, "/x", {
          method: "PATCH",
          params: P(voco, { id }),
          body: eventDraft(),
        })
      ).status,
    ).toBe(403);
    expect((await post(eventAction.POST, P(voco, { id, action: "publish" }))).status).toBe(403);
    expect((await post(eventAction.POST, P(voco, { id, action: "discard" }))).status).toBe(403);
    expect(
      (await call(forexRoute.PUT, "/x", { method: "PUT", params: P(voco), body: { rates: [] } }))
        .status,
    ).toBe(403);
  });

  it("an editor cannot see or change another property's content", async () => {
    await signInAs(await makeUser("content_editor", [voco]));
    const id = (await post(eventsRoute.POST, P(voco), eventDraft())).json.id as string;
    await signInAs(await makeUser("content_editor", [argyle]));
    expect((await call(eventsRoute.GET, "/x", { params: P(voco) })).status).toBe(404);
    expect((await call(eventRoute.GET, "/x", { params: P(voco, { id }) })).status).toBe(404);
    // Using their own property in the URL with the other property's item id also fails.
    expect((await call(eventRoute.GET, "/x", { params: P(argyle, { id }) })).status).toBe(404);
    expect((await post(eventAction.POST, P(argyle, { id, action: "publish" }))).status).toBe(404);
  });
});

describe("forex", () => {
  const rates = [
    { code: "USD", buy: 128.5, sell: 131.2 },
    { code: "EUR", buy: 138.1, sell: 142.4 },
  ];

  beforeEach(async () => {
    await signInAs(await makeUser("content_editor", [voco]));
  });

  it("saves a draft, then saves & publishes in one step", async () => {
    const draft = await call(forexRoute.PUT, "/x", {
      method: "PUT",
      params: P(voco),
      body: { rates },
    });
    expect(draft.status).toBe(200);
    expect(draft.json).toMatchObject({ status: "draft", published: null, isStale: true });

    const live = await call(forexRoute.PUT, "/x", {
      method: "PUT",
      params: P(voco),
      body: { rates, publish: true },
    });
    expect(live.json).toMatchObject({ status: "published", isStale: false, version: 1 });
    expect(await contentVersion(voco)).toBe(1);
  });

  it("rejects sell below buy, duplicates and unknown currencies", async () => {
    const put = (r: unknown) =>
      call(forexRoute.PUT, "/x", { method: "PUT", params: P(voco), body: { rates: r } });
    expect((await put([{ code: "USD", buy: 131, sell: 128 }])).status).toBe(400);
    expect((await put([rates[0], rates[0]])).status).toBe(400);
    expect((await put([{ code: "XYZ", buy: 1, sell: 2 }])).status).toBe(400);
    expect((await put([{ code: "USD", buy: -1, sell: 2 }])).status).toBe(400);
  });

  it("flags rates as stale after the property threshold", async () => {
    await call(forexRoute.PUT, "/x", {
      method: "PUT",
      params: P(voco),
      body: { rates, publish: true },
    });
    await ForexBoard.updateOne(
      { propertyId: voco },
      { $set: { publishedAt: new Date(Date.now() - 25 * 3_600_000) } },
    );
    const res = await call(forexRoute.GET, "/x", { params: P(voco) });
    expect(res.json).toMatchObject({ isStale: true, staleAfterHours: 24 });
  });

  it("supports rollback", async () => {
    await call(forexRoute.PUT, "/x", {
      method: "PUT",
      params: P(voco),
      body: { rates, publish: true },
    });
    await call(forexRoute.PUT, "/x", {
      method: "PUT",
      params: P(voco),
      body: { rates: [{ code: "USD", buy: 1, sell: 2 }], publish: true },
    });
    const rb = await call(forexAction.POST, "/x", {
      method: "POST",
      params: P(voco, { action: "rollback" }),
      body: {},
    });
    expect((rb.json.published as { rates: unknown[] }).rates).toHaveLength(2);
  });
});

describe("dashboard", () => {
  it("summarises live content, expiring items and stale forex", async () => {
    await signInAs(await makeUser("content_editor", [voco]));
    const soon = new Date(Date.now() + 86_400_000).toISOString();
    const start = new Date(Date.now() + 3_600_000).toISOString();
    const id = (await post(eventsRoute.POST, P(voco), eventDraft({ startAt: start, endAt: soon })))
      .json.id as string;
    await post(eventAction.POST, P(voco, { id, action: "publish" }));
    await post(promosRoute.POST, P(voco), promoDraft()); // draft only

    await signInAs(await makeUser("viewer", [voco]));
    const res = await call(dashboardRoute.GET, "/x", { params: P(voco) });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({
      counts: { eventsLive: 1, promotionsLive: 0, unpublishedChanges: 1 },
      forex: { isStale: true, rateCount: 0 },
      screens: { total: 0, online: 0 },
    });
    expect((res.json.expiringSoon as { id: string }[]).map((e) => e.id)).toEqual([id]);
  });
});
