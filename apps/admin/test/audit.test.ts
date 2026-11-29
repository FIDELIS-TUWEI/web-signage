import { describe, expect, it } from "vitest";
import * as auditRoute from "@/app/api/audit/route";
import * as auditExport from "@/app/api/audit/export/route";
import * as venuesRoute from "@/app/api/properties/[propertyId]/venues/route";
import * as venueRoute from "@/app/api/properties/[propertyId]/venues/[venueId]/route";
import { diff } from "@/server/audit/diff";
import { AuditLog } from "@/server/db/models";
import { call, makeProperty, makeUser, signInAs } from "./helpers";

describe("diff", () => {
  it("produces a flattened field diff", () => {
    expect(
      diff({ name: "A", settings: { x: 1, y: 2 } }, { name: "B", settings: { x: 1, y: 3 } }),
    ).toEqual({
      name: { before: "A", after: "B" },
      "settings.y": { before: 2, after: 3 },
    });
    expect(diff({ a: 1 }, { a: 1 })).toBeNull();
  });

  it("never records secrets", () => {
    const changes = diff(
      { passwordHash: "old", tokenHash: "t1" },
      { passwordHash: "new", tokenHash: "t2" },
    );
    expect(JSON.stringify(changes)).not.toMatch(/old|new|t1|t2/);
    expect(changes?.passwordHash).toEqual({ before: "[redacted]", after: "[redacted]" });
  });
});

describe("audit trail", () => {
  it("records create/update/delete with who, what, when and before/after", async () => {
    const voco = (await makeProperty("voco")).id;
    const editor = await makeUser("content_editor", [voco]);
    await signInAs(editor);
    const created = await call(venuesRoute.POST, "/x", {
      method: "POST",
      params: { propertyId: voco },
      body: { name: "Tsavo" },
    });
    const id = created.json.id as string;
    await call(venueRoute.PATCH, "/x", {
      method: "PATCH",
      params: { propertyId: voco, venueId: id },
      body: { name: "Tsavo Hall" },
    });
    await call(venueRoute.DELETE, "/x", {
      method: "DELETE",
      params: { propertyId: voco, venueId: id },
    });

    const logs = await AuditLog.find({ "entity.type": "venue" }).sort({ at: 1 }).lean();
    expect(logs.map((l) => l.action)).toEqual(["venue.create", "venue.update", "venue.delete"]);
    expect(logs.every((l) => l.actor.id?.toHexString() === editor.id)).toBe(true);
    expect(logs[1]?.changes).toMatchObject({ name: { before: "Tsavo", after: "Tsavo Hall" } });
    expect(logs.every((l) => l.propertyIds.map(String).includes(voco))).toBe(true);
    expect(logs.every((l) => l.expireAt.getTime() > Date.now())).toBe(true);
  });

  it("IT managers only see their own properties' entries", async () => {
    const voco = (await makeProperty("voco")).id;
    const argyle = (await makeProperty("argyle")).id;
    await signInAs(await makeUser("content_editor", [argyle]));
    await call(venuesRoute.POST, "/x", {
      method: "POST",
      params: { propertyId: argyle },
      body: { name: "Argyle Room" },
    });
    await signInAs(await makeUser("content_editor", [voco]));
    await call(venuesRoute.POST, "/x", {
      method: "POST",
      params: { propertyId: voco },
      body: { name: "voco Room" },
    });

    await signInAs(await makeUser("it_manager", [voco]));
    const res = await call(auditRoute.GET, "/api/audit", { query: { entityType: "venue" } });
    const items = res.json.items as { entity: { label: string } }[];
    expect(items.map((i) => i.entity.label)).toEqual(["voco Room"]);

    const other = await call(auditRoute.GET, "/api/audit", { query: { propertyId: argyle } });
    expect(other.json.items).toEqual([]);
  });

  it("exports CSV safe to open in Excel, and logs the export", async () => {
    const voco = (await makeProperty("voco")).id;
    await signInAs(await makeUser("content_editor", [voco]));
    await call(venuesRoute.POST, "/x", {
      method: "POST",
      params: { propertyId: voco },
      body: { name: "=HYPERLINK(1)" },
    });
    await signInAs(await makeUser("it_manager", [voco]));
    const res = await call(auditExport.GET, "/api/audit/export");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/csv");
    expect(res.text.split("\n")[0]).toContain("time,actor_type");
    expect(res.text).toContain(`"'=HYPERLINK(1)"`);
    expect(await AuditLog.exists({ action: "audit.export" })).not.toBeNull();
  });
});
