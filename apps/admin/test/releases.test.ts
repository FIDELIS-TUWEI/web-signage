import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const bucket = vi.hoisted(() => new Map<string, number>());
vi.mock("@/server/storage/s3", () => ({
  storageConfigured: () => true,
  presignPut: vi.fn(async (key: string) => ({
    url: `https://bucket.test/${key}?X-Amz-Signature=put`,
    headers: { "content-type": "application/vnd.android.package-archive" },
    expiresAt: new Date(Date.now() + 900_000),
  })),
  presignGet: vi.fn(async (key: string) => ({
    url: `https://bucket.test/${key}?X-Amz-Signature=get`,
    expiresAt: new Date(Date.now() + 600_000),
  })),
  headObject: vi.fn(async (key: string) => (bucket.has(key) ? { bytes: bucket.get(key)! } : null)),
}));

import * as linkPublic from "@/app/api/app/d/[token]/route";
import * as latestRoute from "@/app/api/app/latest/route";
import * as releaseRoute from "@/app/api/app/releases/[releaseId]/route";
import * as downloadRoute from "@/app/api/app/releases/[releaseId]/download/route";
import * as linkRoute from "@/app/api/app/releases/[releaseId]/link/route";
import * as releasesRoute from "@/app/api/app/releases/route";
import * as uploadRoute from "@/app/api/app/releases/upload-url/route";
import * as claimRoute from "@/app/api/properties/[propertyId]/screens/pair/route";
import * as pairRoute from "@/app/api/player/pair/route";
import * as pairStatusRoute from "@/app/api/player/pair/status/route";
import { AuditLog } from "@/server/db/models";
import { resetEnvCache } from "@/server/env";
import { call, makeProperty, makeUser, makeZone, signInAs, signOut } from "./helpers";

const CI_TOKEN = "ci-token-0123456789-abcdefghijklmnopqrstuvwxyz";
const ci = { authorization: `Bearer ${CI_TOKEN}` };
const SHA = "a".repeat(64);

beforeEach(() => {
  bucket.clear();
  process.env.RELEASE_UPLOAD_TOKEN = CI_TOKEN;
  resetEnvCache();
});
afterEach(() => {
  delete process.env.RELEASE_UPLOAD_TOKEN;
  resetEnvCache();
});

/** CI flow: ask for upload URL → "upload" → register. */
async function ciRelease(
  versionCode: number,
  versionName: string,
  extra: Record<string, unknown> = {},
) {
  const up = await call(uploadRoute.POST, "/x", {
    method: "POST",
    headers: ci,
    body: { versionCode, versionName },
  });
  expect(up.status).toBe(200);
  const key = up.json.storageKey as string;
  bucket.set(key, 40_000_000);
  return call(releasesRoute.POST, "/x", {
    method: "POST",
    headers: ci,
    body: {
      versionCode,
      versionName,
      storageKey: key,
      sha256: SHA,
      bytes: 40_000_000,
      releaseNotes: `Release ${versionName}`,
      ...extra,
    },
  });
}

describe("CI release registration", () => {
  it("uploads via presigned URL and registers after verifying the object", async () => {
    const res = await ciRelease(12, "1.2.0");
    expect(res.status).toBe(201);
    expect(res.json).toMatchObject({
      versionCode: 12,
      versionName: "1.2.0",
      createdBy: "ci",
      withdrawn: false,
    });
    expect(
      await AuditLog.exists({ action: "app_release.create", "actor.label": "ci" }),
    ).not.toBeNull();
  });

  it("rejects a wrong token, missing uploads, size mismatches and duplicates", async () => {
    const bad = await call(uploadRoute.POST, "/x", {
      method: "POST",
      headers: { authorization: "Bearer nope" },
      body: { versionCode: 1, versionName: "1.0.0" },
    });
    expect(bad.status).toBe(401);

    const missing = await call(releasesRoute.POST, "/x", {
      method: "POST",
      headers: ci,
      body: {
        versionCode: 5,
        versionName: "1.0.5",
        storageKey: "player/apk/x.apk",
        sha256: SHA,
        bytes: 1_000_000,
      },
    });
    expect(missing.status).toBe(400);

    bucket.set("player/apk/y.apk", 999_999);
    const mismatch = await call(releasesRoute.POST, "/x", {
      method: "POST",
      headers: ci,
      body: {
        versionCode: 6,
        versionName: "1.0.6",
        storageKey: "player/apk/y.apk",
        sha256: SHA,
        bytes: 1_000_000,
      },
    });
    expect(mismatch.status).toBe(400);

    await ciRelease(7, "1.0.7");
    const dup = await call(uploadRoute.POST, "/x", {
      method: "POST",
      headers: ci,
      body: { versionCode: 7, versionName: "1.0.7" },
    });
    expect(dup.status).toBe(409);
  });

  it("validates inputs (no path tricks in storage keys)", async () => {
    const res = await call(releasesRoute.POST, "/x", {
      method: "POST",
      headers: ci,
      body: {
        versionCode: 8,
        versionName: "1.0.8",
        storageKey: "../secrets.apk",
        sha256: SHA,
        bytes: 1_000_000,
      },
    });
    expect(res.status).toBe(400);
  });
});

describe("release management (RBAC)", () => {
  it("IT managers manage releases; content editors can't even see them", async () => {
    const id = (await ciRelease(10, "1.1.0")).json.id as string;
    await signInAs(await makeUser("content_editor", [(await makeProperty("voco")).id]));
    expect((await call(releasesRoute.GET, "/x")).status).toBe(403);
    expect((await call(downloadRoute.GET, "/x", { params: { releaseId: id } })).status).toBe(403);

    await signInAs(await makeUser("it_manager", [(await makeProperty("argyle")).id]));
    const list = await call(releasesRoute.GET, "/x");
    expect((list.json.items as { versionCode: number }[]).map((r) => r.versionCode)).toEqual([10]);
    const dl = await call(downloadRoute.GET, "/x", { params: { releaseId: id } });
    expect(dl.status).toBe(302);
    expect(dl.headers.get("location")).toContain("X-Amz-Signature=get");

    const upd = await call(releaseRoute.PATCH, "/x", {
      method: "PATCH",
      params: { releaseId: id },
      body: { mandatory: true },
    });
    expect(upd.json).toMatchObject({ mandatory: true });
  });
});

describe("QR download links", () => {
  it("work without login, expire, and can't be tampered with", async () => {
    const id = (await ciRelease(20, "2.0.0")).json.id as string;
    await signInAs(await makeUser("it_manager", [(await makeProperty("voco")).id]));
    const link = await call(linkRoute.POST, "/x", { method: "POST", params: { releaseId: id } });
    const token = (link.json.url as string).split("/api/app/d/")[1]!;
    signOut();

    const ok = await call(linkPublic.GET, "/x", { params: { token } });
    expect(ok.status).toBe(302);

    const [rid, exp, sig] = token.split(".");
    const tampered = await call(linkPublic.GET, "/x", {
      params: { token: `${rid}.${Number(exp) + 9_999_999}.${sig}` },
    });
    expect(tampered.status).toBe(410);

    vi.setSystemTime(Date.now() + 31 * 60_000);
    expect((await call(linkPublic.GET, "/x", { params: { token } })).status).toBe(410);
    vi.useRealTimers();

    expect((await call(linkPublic.GET, "/x", { params: { token: "garbage" } })).status).toBe(404);
  });
});

describe("device self-update", () => {
  async function device() {
    const voco = (await makeProperty("voco")).id;
    const zone = await makeZone(voco);
    signOut();
    const { code, pollSecret } = (await call(pairRoute.POST, "/x", { method: "POST", body: {} }))
      .json as { code: string; pollSecret: string };
    await signInAs(await makeUser("it_manager", [voco]));
    await call(claimRoute.POST, "/x", {
      method: "POST",
      params: { propertyId: voco },
      body: { code, name: "Lobby 1", zoneId: zone },
    });
    const token = (
      await call(pairStatusRoute.POST, "/x", { method: "POST", body: { code, pollSecret } })
    ).json.deviceToken as string;
    return { authorization: `Bearer ${token}` };
  }

  it("offers the newest non-withdrawn release, carrying a skipped mandatory flag", async () => {
    const auth = await device();
    await ciRelease(11, "1.1.0", { mandatory: true });
    await ciRelease(12, "1.2.0");
    const withdrawnId = (await ciRelease(13, "1.3.0")).json.id as string;
    await signInAs(await makeUser("super_admin"));
    await call(releaseRoute.PATCH, "/x", {
      method: "PATCH",
      params: { releaseId: withdrawnId },
      body: { withdrawn: true },
    });

    const fromTen = await call(latestRoute.GET, "/x", {
      headers: auth,
      query: { versionCode: "10" },
    });
    expect(fromTen.json).toMatchObject({
      available: true,
      versionCode: 12,
      mandatory: true,
      sha256: SHA,
    });
    const fromEleven = await call(latestRoute.GET, "/x", {
      headers: auth,
      query: { versionCode: "11" },
    });
    expect(fromEleven.json).toMatchObject({ versionCode: 12, mandatory: false });
    const upToDate = await call(latestRoute.GET, "/x", {
      headers: auth,
      query: { versionCode: "12" },
    });
    expect(upToDate.json).toEqual({ available: false });
    expect((await call(latestRoute.GET, "/x", { query: { versionCode: "1" } })).status).toBe(401);
  });
});
