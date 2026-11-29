import type { HeartbeatResponseDTO, Manifest } from "@pulse/shared";
import { createHash } from "node:crypto";
import { Types } from "mongoose";
import { beforeEach, describe, expect, it } from "vitest";
import * as pinRoute from "@/app/api/properties/[propertyId]/maintenance-pin/route";
import * as previewRoute from "@/app/api/properties/[propertyId]/preview/route";
import * as commandsRoute from "@/app/api/properties/[propertyId]/screens/[screenId]/commands/route";
import * as historyRoute from "@/app/api/properties/[propertyId]/screens/[screenId]/heartbeats/route";
import * as screenRoute from "@/app/api/properties/[propertyId]/screens/[screenId]/route";
import * as claimRoute from "@/app/api/properties/[propertyId]/screens/pair/route";
import * as ackRoute from "@/app/api/player/commands/[commandId]/ack/route";
import * as heartbeatRoute from "@/app/api/player/heartbeat/route";
import * as manifestRoute from "@/app/api/player/manifest/route";
import * as pairRoute from "@/app/api/player/pair/route";
import * as pairStatusRoute from "@/app/api/player/pair/status/route";
import * as unpairRoute from "@/app/api/player/unpair/route";
import { AuditLog, ScreenCommand } from "@/server/db/models";
import { call, makeProperty, makeUser, makeZone, signInAs, signOut } from "./helpers";

let voco: string;
let argyle: string;
let lobby: string;

beforeEach(async () => {
  voco = (await makeProperty("voco")).id;
  argyle = (await makeProperty("argyle")).id;
  lobby = await makeZone(voco);
});

async function pair(propertyId = voco, zoneId = lobby, name = "Lobby 1") {
  signOut();
  const { code, pollSecret } = (await call(pairRoute.POST, "/x", { method: "POST", body: {} }))
    .json as { code: string; pollSecret: string };
  await signInAs(await makeUser("it_manager", [propertyId]));
  const screenId = (
    await call(claimRoute.POST, "/x", {
      method: "POST",
      params: { propertyId },
      body: { code, name, zoneId },
    })
  ).json.id as string;
  const token = (
    await call(pairStatusRoute.POST, "/x", { method: "POST", body: { code, pollSecret } })
  ).json.deviceToken as string;
  return { screenId, token, auth: { authorization: `Bearer ${token}` } };
}

const beat = (auth: Record<string, string>, extra: Record<string, unknown> = {}) =>
  call(heartbeatRoute.POST, "/api/player/heartbeat", {
    method: "POST",
    headers: auth,
    body: {
      contentVersion: 3,
      device: { appVersion: "0.1.0", model: "HiDPT" },
      telemetry: {
        uptimeSec: 120,
        freeStorageMb: 5120,
        appMemoryMb: 180.44,
        availMemoryMb: 700,
        kioskActive: true,
        deviceOwner: true,
        realtime: "connected",
        networkType: "ETHERNET",
        ip: "10.20.1.45",
      },
      ...extra,
    },
  });

describe("heartbeat", () => {
  it("records health telemetry and history", async () => {
    const { screenId, auth } = await pair();
    const res = await beat(auth);
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ contentVersion: 0, commands: [] });
    const screen = await call(screenRoute.GET, "/x", { params: { propertyId: voco, screenId } });
    expect(screen.json).toMatchObject({
      online: true,
      contentVersion: 3,
      telemetry: {
        appVersion: "0.1.0",
        freeStorageMb: 5120,
        appMemoryMb: 180.4,
        kioskActive: true,
        deviceOwner: true,
        realtime: "connected",
        networkType: "ETHERNET",
        ip: "10.20.1.45",
        publicIp: "10.0.0.1",
      },
    });
    const hist = await call(historyRoute.GET, "/x", {
      params: { propertyId: voco, screenId },
      query: { hours: "24" },
    });
    expect((hist.json.items as { appMemoryMb: number }[])[0]?.appMemoryMb).toBe(180.4);
  });

  it("rejects malformed telemetry", async () => {
    const { auth } = await pair();
    expect((await beat(auth, { telemetry: { appMemoryMb: -5 } })).status).toBe(400);
    expect((await beat(auth, { telemetry: { lastError: "x".repeat(400) } })).status).toBe(400);
  });
});

describe("remote commands", () => {
  it("delivers via heartbeat until acknowledged, then stops", async () => {
    const { screenId, auth } = await pair();
    await signInAs(await makeUser("it_manager", [voco]));
    const cmd = await call(commandsRoute.POST, "/x", {
      method: "POST",
      params: { propertyId: voco, screenId },
      body: { type: "identify" },
    });
    expect(cmd.status).toBe(201);
    const id = cmd.json.id as string;

    const first = (await beat(auth)).json as unknown as HeartbeatResponseDTO;
    expect(first.commands.map((c) => c.type)).toEqual(["identify"]);
    // Not acked yet → offered again (e.g. the app restarted mid-way).
    expect(((await beat(auth)).json as unknown as HeartbeatResponseDTO).commands).toHaveLength(1);

    const ack = await call(ackRoute.POST, `/api/player/commands/${id}/ack`, {
      method: "POST",
      headers: auth,
      body: { status: "acked", result: { shown: true } },
    });
    expect(ack.status).toBe(204);
    // Duplicate ack (delivered twice via realtime + heartbeat) is harmless.
    expect(
      (
        await call(ackRoute.POST, `/api/player/commands/${id}/ack`, {
          method: "POST",
          headers: auth,
          body: { status: "acked" },
        })
      ).status,
    ).toBe(204);
    expect(((await beat(auth)).json as unknown as HeartbeatResponseDTO).commands).toEqual([]);

    const list = await call(commandsRoute.GET, "/x", { params: { propertyId: voco, screenId } });
    expect((list.json.items as { status: string; result: unknown }[])[0]).toMatchObject({
      status: "acked",
      result: { shown: true },
    });
    expect(await AuditLog.exists({ action: "screen.command" })).not.toBeNull();
    expect(
      await AuditLog.exists({ action: "screen.command_ack", "actor.type": "device" }),
    ).not.toBeNull();
  });

  it("expires commands a screen never picked up", async () => {
    const { screenId, auth } = await pair();
    await signInAs(await makeUser("it_manager", [voco]));
    const id = (
      await call(commandsRoute.POST, "/x", {
        method: "POST",
        params: { propertyId: voco, screenId },
        body: { type: "refresh_content" },
      })
    ).json.id as string;
    // createdAt is immutable in Mongoose — back-date through the driver.
    await ScreenCommand.collection.updateOne(
      { _id: new Types.ObjectId(id) },
      { $set: { createdAt: new Date(Date.now() - 2 * 3_600_000) } },
    );
    expect(((await beat(auth)).json as unknown as HeartbeatResponseDTO).commands).toEqual([]);
    expect((await ScreenCommand.findById(id).lean())?.status).toBe("expired");
  });

  it("enforces RBAC and isolation", async () => {
    const { screenId } = await pair();
    const other = await pair(argyle, await makeZone(argyle), "Argyle 1");
    await signInAs(await makeUser("it_manager", [voco]));
    const id = (
      await call(commandsRoute.POST, "/x", {
        method: "POST",
        params: { propertyId: voco, screenId },
        body: { type: "reload_app" },
      })
    ).json.id as string;

    // Another screen can't acknowledge this screen's command.
    expect(
      (
        await call(ackRoute.POST, `/api/player/commands/${id}/ack`, {
          method: "POST",
          headers: other.auth,
          body: { status: "acked" },
        })
      ).status,
    ).toBe(404);

    await signInAs(await makeUser("content_editor", [voco]));
    expect(
      (
        await call(commandsRoute.POST, "/x", {
          method: "POST",
          params: { propertyId: voco, screenId },
          body: { type: "reload_app" },
        })
      ).status,
    ).toBe(403);
    expect(
      (await call(commandsRoute.GET, "/x", { params: { propertyId: voco, screenId } })).status,
    ).toBe(200);

    await signInAs(await makeUser("it_manager", [argyle]));
    expect(
      (
        await call(commandsRoute.POST, "/x", {
          method: "POST",
          params: { propertyId: voco, screenId },
          body: { type: "identify" },
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await call(commandsRoute.POST, "/x", {
          method: "POST",
          params: { propertyId: argyle, screenId },
          body: { type: "identify" },
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await call(commandsRoute.POST, "/x", {
          method: "POST",
          params: { propertyId: voco, screenId },
          body: { type: "format_disk" },
        })
      ).status,
    ).toBe(404);
  });
});

describe("maintenance", () => {
  it("lets the device unpair itself from the maintenance menu", async () => {
    const { auth } = await pair();
    expect((await call(unpairRoute.POST, "/x", { method: "POST", headers: auth })).status).toBe(
      204,
    );
    expect((await call(manifestRoute.GET, "/x", { headers: auth })).status).toBe(401);
    expect(
      await AuditLog.exists({ action: "screen.unpair", "meta.via": "maintenance_menu" }),
    ).not.toBeNull();
  });

  it("ships a verifiable PIN hash to devices only, never to previews", async () => {
    const { auth } = await pair();
    await signInAs(await makeUser("content_editor", [voco]));
    expect(
      (
        await call(pinRoute.PUT, "/x", {
          method: "PUT",
          params: { propertyId: voco },
          body: { pin: "4321" },
        })
      ).status,
    ).toBe(403);

    await signInAs(await makeUser("it_manager", [voco]));
    expect(
      (
        await call(pinRoute.PUT, "/x", {
          method: "PUT",
          params: { propertyId: voco },
          body: { pin: "12" },
        })
      ).status,
    ).toBe(400);
    const set = await call(pinRoute.PUT, "/x", {
      method: "PUT",
      params: { propertyId: voco },
      body: { pin: "4321" },
    });
    expect(set.json).toEqual({ set: true });
    expect(set.text).not.toContain("4321");

    const m = (await call(manifestRoute.GET, "/x", { headers: auth })).json as unknown as Manifest;
    const [v, salt, hex] = (m.property.maintenancePinHash ?? "").split("$");
    expect(v).toBe("v1");
    expect(createHash("sha256").update(`${salt}:4321`).digest("hex")).toBe(hex);

    const preview = (
      await call(previewRoute.GET, "/x", { params: { propertyId: voco }, query: { zoneId: lobby } })
    ).json as unknown as Manifest;
    expect(preview.property.maintenancePinHash).toBeNull();

    await call(pinRoute.PUT, "/x", {
      method: "PUT",
      params: { propertyId: voco },
      body: { pin: null },
    });
    expect((await call(pinRoute.GET, "/x", { params: { propertyId: voco } })).json).toEqual({
      set: false,
    });
    expect(await AuditLog.exists({ action: "property.maintenance_pin_set" })).not.toBeNull();
  });
});
