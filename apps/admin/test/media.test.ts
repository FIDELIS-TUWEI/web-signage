import { beforeEach, describe, expect, it, vi } from "vitest";

// Cloudinary is mocked: these tests cover our verification and safe-delete rules.
const remote = vi.hoisted(() => ({
  resource: null as null | Record<string, unknown>,
  destroyed: [] as string[],
}));
vi.mock("@/server/media/cloudinary", () => ({
  mediaFolder: (pid: string) => `pulse/${pid}`,
  signUpload: (kind: string, pid: string) => ({
    uploadUrl: `https://api.cloudinary.com/v1_1/demo/${kind}/upload`,
    fields: { api_key: "k", signature: "sig", timestamp: "1", folder: `pulse/${pid}` },
    maxBytes: 1,
    formats: ["jpg"],
  }),
  fetchResource: vi.fn(async () => remote.resource),
  destroyResource: vi.fn(async (_kind: string, publicId: string) => {
    remote.destroyed.push(publicId);
  }),
  renditionUrls: () => ({
    hd: "https://cdn/hd",
    sd: "https://cdn/sd",
    poster: null,
    thumb: "https://cdn/thumb",
  }),
  isMediaConfigured: () => true,
}));

import * as eventsRoute from "@/app/api/properties/[propertyId]/events/route";
import * as mediaRoute from "@/app/api/properties/[propertyId]/media/route";
import * as mediaItem from "@/app/api/properties/[propertyId]/media/[mediaId]/route";
import * as signRoute from "@/app/api/properties/[propertyId]/media/sign/route";
import { AuditLog, Media } from "@/server/db/models";
import { eventDraft } from "./content-helpers";
import { call, makeProperty, makeUser, signInAs } from "./helpers";

let voco: string;
let argyle: string;

const image = (pid: string, over: Record<string, unknown> = {}) => ({
  publicId: `pulse/${pid}/lobby-hero`,
  version: 17,
  format: "jpg",
  bytes: 2_000_000,
  width: 3840,
  height: 2160,
  durationSec: null,
  secureUrl: "https://res.cloudinary.com/demo/image/upload/v17/lobby-hero.jpg",
  etag: "abc123",
  ...over,
});

beforeEach(async () => {
  voco = (await makeProperty("voco")).id;
  argyle = (await makeProperty("argyle")).id;
  remote.resource = null;
  remote.destroyed = [];
  await signInAs(await makeUser("content_editor", [voco]));
});

const register = (pid: string, publicId: string, kind = "image") =>
  call(mediaRoute.POST, "/x", {
    method: "POST",
    params: { propertyId: pid },
    body: { kind, title: "Lobby hero", publicId },
  });

describe("upload", () => {
  it("issues signatures pinned to the property folder", async () => {
    const res = await call(signRoute.POST, "/x", {
      method: "POST",
      params: { propertyId: voco },
      body: { kind: "image" },
    });
    expect(res.status).toBe(200);
    expect((res.json.fields as Record<string, string>).folder).toBe(`pulse/${voco}`);
  });

  it("registers a verified upload with renditions and audits it", async () => {
    remote.resource = image(voco);
    const res = await register(voco, `pulse/${voco}/lobby-hero`);
    expect(res.status).toBe(201);
    expect(res.json).toMatchObject({
      kind: "image",
      bytes: 2_000_000,
      width: 3840,
      renditions: { hd: "https://cdn/hd" },
    });
    expect((await Media.findById(res.json.id).lean())?.checksum).toBe("abc123");
    expect(await AuditLog.exists({ action: "media.upload" })).not.toBeNull();
  });

  it("refuses uploads from another property's folder", async () => {
    remote.resource = image(argyle);
    expect((await register(voco, `pulse/${argyle}/lobby-hero`)).status).toBe(400);
  });

  it("deletes and rejects files that break the size/format policy", async () => {
    remote.resource = image(voco, { bytes: 50 * 1024 * 1024 });
    expect((await register(voco, `pulse/${voco}/lobby-hero`)).status).toBe(400);
    remote.resource = image(voco, { format: "gif" });
    expect((await register(voco, `pulse/${voco}/lobby-hero`)).status).toBe(400);
    expect(remote.destroyed).toEqual([`pulse/${voco}/lobby-hero`, `pulse/${voco}/lobby-hero`]);
  });

  it("viewers cannot upload", async () => {
    await signInAs(await makeUser("viewer", [voco]));
    expect(
      (
        await call(signRoute.POST, "/x", {
          method: "POST",
          params: { propertyId: voco },
          body: { kind: "image" },
        })
      ).status,
    ).toBe(403);
  });
});

describe("safe delete", () => {
  it("blocks deleting media that content uses, and allows it once unused", async () => {
    remote.resource = image(voco);
    const mediaId = (await register(voco, `pulse/${voco}/lobby-hero`)).json.id as string;
    await call(eventsRoute.POST, "/x", {
      method: "POST",
      params: { propertyId: voco },
      body: eventDraft({ imageMediaId: mediaId }),
    });

    const usage = await call(mediaItem.GET, "/x", { params: { propertyId: voco, mediaId } });
    expect((usage.json.usage as { type: string }[]).map((u) => u.type)).toEqual(["event"]);
    const list = await call(mediaRoute.GET, "/x", { params: { propertyId: voco } });
    expect((list.json.items as { usageCount: number }[])[0]?.usageCount).toBe(1);

    const blocked = await call(mediaItem.DELETE, "/x", {
      method: "DELETE",
      params: { propertyId: voco, mediaId },
    });
    expect(blocked.status).toBe(409);
    expect(remote.destroyed).toEqual([]);

    const fresh = await (async () => {
      remote.resource = image(voco, { publicId: `pulse/${voco}/unused` });
      return (await register(voco, `pulse/${voco}/unused`)).json.id as string;
    })();
    const ok = await call(mediaItem.DELETE, "/x", {
      method: "DELETE",
      params: { propertyId: voco, mediaId: fresh },
    });
    expect(ok.status).toBe(204);
    expect(remote.destroyed).toEqual([`pulse/${voco}/unused`]);
    expect((await Media.findById(fresh).lean())?.deletedAt).toBeInstanceOf(Date);
  });

  it("cannot touch another property's media", async () => {
    remote.resource = image(voco);
    const mediaId = (await register(voco, `pulse/${voco}/lobby-hero`)).json.id as string;
    await signInAs(await makeUser("content_editor", [argyle]));
    expect(
      (
        await call(mediaItem.DELETE, "/x", {
          method: "DELETE",
          params: { propertyId: argyle, mediaId },
        })
      ).status,
    ).toBe(404);
  });
});
