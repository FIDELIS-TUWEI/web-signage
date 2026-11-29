import { beforeEach, describe, expect, it } from "vitest";
import * as auditRoute from "@/app/api/audit/route";
import * as auditExport from "@/app/api/audit/export/route";
import * as propertiesRoute from "@/app/api/properties/route";
import * as propertyRoute from "@/app/api/properties/[propertyId]/route";
import * as venuesRoute from "@/app/api/properties/[propertyId]/venues/route";
import * as zonesRoute from "@/app/api/properties/[propertyId]/zones/route";
import * as userRoute from "@/app/api/users/[userId]/route";
import * as usersRoute from "@/app/api/users/route";
import { call, makeProperty, makeUser, signInAs } from "./helpers";

let voco: string;
let argyle: string;

beforeEach(async () => {
  voco = (await makeProperty("voco", "voco Nairobi Airport Suites")).id;
  argyle = (await makeProperty("argyle", "Argyle Grand Hotel")).id;
});

describe("unauthenticated", () => {
  it("gets 401 everywhere", async () => {
    expect((await call(usersRoute.GET, "/api/users")).status).toBe(401);
    expect((await call(auditRoute.GET, "/api/audit")).status).toBe(401);
    expect((await call(propertiesRoute.GET, "/api/properties")).status).toBe(401);
    expect((await call(venuesRoute.GET, "/api/x", { params: { propertyId: voco } })).status).toBe(
      401,
    );
  });
});

describe("Content Editor", () => {
  beforeEach(async () => {
    await signInAs(await makeUser("content_editor", [voco]));
  });

  it("cannot reach user management", async () => {
    expect((await call(usersRoute.GET, "/api/users")).status).toBe(403);
    const invite = await call(usersRoute.POST, "/api/users", {
      method: "POST",
      body: { email: "new@example.test", name: "New Person", role: "viewer", propertyIds: [voco] },
    });
    expect(invite.status).toBe(403);
  });

  it("cannot read or export the audit log", async () => {
    expect((await call(auditRoute.GET, "/api/audit")).status).toBe(403);
    expect((await call(auditExport.GET, "/api/audit/export")).status).toBe(403);
  });

  it("cannot manage zones or properties", async () => {
    const zone = await call(zonesRoute.POST, "/x", {
      method: "POST",
      params: { propertyId: voco },
      body: { name: "Lobby", slug: "lobby", kind: "lobby" },
    });
    expect(zone.status).toBe(403);
    const prop = await call(propertyRoute.PATCH, "/x", {
      method: "PATCH",
      params: { propertyId: voco },
      body: { name: "Hacked" },
    });
    expect(prop.status).toBe(403);
  });

  it("can work on its own property's content", async () => {
    const res = await call(venuesRoute.POST, "/x", {
      method: "POST",
      params: { propertyId: voco },
      body: { name: "Kilimanjaro Room" },
    });
    expect(res.status).toBe(201);
  });

  it("cannot see or touch another property's content (404, not 403)", async () => {
    const read = await call(venuesRoute.GET, "/x", { params: { propertyId: argyle } });
    expect(read.status).toBe(404);
    const write = await call(venuesRoute.POST, "/x", {
      method: "POST",
      params: { propertyId: argyle },
      body: { name: "Sneaky" },
    });
    expect(write.status).toBe(404);
    const prop = await call(propertyRoute.GET, "/x", { params: { propertyId: argyle } });
    expect(prop.status).toBe(404);
  });

  it("only lists its own properties", async () => {
    const res = await call(propertiesRoute.GET, "/api/properties");
    expect((res.json.items as { id: string }[]).map((p) => p.id)).toEqual([voco]);
  });
});

describe("Viewer", () => {
  beforeEach(async () => {
    await signInAs(await makeUser("viewer", [voco]));
  });

  it("is read-only", async () => {
    expect((await call(venuesRoute.GET, "/x", { params: { propertyId: voco } })).status).toBe(200);
    const write = await call(venuesRoute.POST, "/x", {
      method: "POST",
      params: { propertyId: voco },
      body: { name: "Nope" },
    });
    expect(write.status).toBe(403);
  });
});

describe("IT Manager", () => {
  let itm: Awaited<ReturnType<typeof makeUser>>;
  beforeEach(async () => {
    itm = await makeUser("it_manager", [voco]);
    await signInAs(itm);
  });

  const invite = (role: string, propertyIds: string[]) =>
    call(usersRoute.POST, "/api/users", {
      method: "POST",
      body: {
        email: `${role}-${Math.random()}@example.test`.replace("0.", ""),
        name: "Invited Person",
        role,
        propertyIds,
      },
    });

  it("can invite editors and viewers to its own property and gets a one-time link", async () => {
    const res = await invite("content_editor", [voco]);
    expect(res.status).toBe(201);
    expect(String((res.json.link as { url: string }).url)).toMatch(
      /^http:\/\/localhost:3000\/invite\/[A-Za-z0-9_-]{43}$/,
    );
    expect((await invite("viewer", [voco])).status).toBe(201);
  });

  it("cannot invite IT managers or super admins", async () => {
    expect((await invite("it_manager", [voco])).status).toBe(403);
    expect((await invite("super_admin", [])).status).toBe(403);
  });

  it("cannot invite into another property", async () => {
    expect((await invite("content_editor", [argyle])).status).toBe(403);
    expect((await invite("content_editor", [voco, argyle])).status).toBe(403);
  });

  it("only sees users of its own properties", async () => {
    const own = await makeUser("content_editor", [voco]);
    const other = await makeUser("content_editor", [argyle]);
    await makeUser("super_admin");
    const res = await call(usersRoute.GET, "/api/users");
    const ids = (res.json.items as { id: string }[]).map((u) => u.id);
    expect(ids).toContain(own.id);
    expect(ids).not.toContain(other.id);
    expect((await call(userRoute.GET, "/x", { params: { userId: other.id } })).status).toBe(404);
  });

  it("cannot modify peers, super admins or itself", async () => {
    const peer = await makeUser("it_manager", [voco]);
    const sa = await makeUser("super_admin");
    expect(
      (
        await call(userRoute.PATCH, "/x", {
          method: "PATCH",
          params: { userId: peer.id },
          body: { status: "disabled" },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await call(userRoute.PATCH, "/x", {
          method: "PATCH",
          params: { userId: sa.id },
          body: { status: "disabled" },
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await call(userRoute.PATCH, "/x", {
          method: "PATCH",
          params: { userId: itm.id },
          body: { role: "super_admin" },
        })
      ).status,
    ).toBe(403);
  });

  it("cannot promote an editor beyond editor", async () => {
    const ed = await makeUser("content_editor", [voco]);
    const res = await call(userRoute.PATCH, "/x", {
      method: "PATCH",
      params: { userId: ed.id },
      body: { role: "it_manager" },
    });
    expect(res.status).toBe(403);
  });

  it("keeps a user's other-property assignments when editing", async () => {
    const shared = await makeUser("content_editor", [voco, argyle]);
    const res = await call(userRoute.PATCH, "/x", {
      method: "PATCH",
      params: { userId: shared.id },
      body: { role: "viewer" },
    });
    expect(res.status).toBe(200);
    expect(new Set(res.json.propertyIds as string[])).toEqual(new Set([voco, argyle]));
  });

  it("can manage zones in its property but not create properties", async () => {
    const zone = await call(zonesRoute.POST, "/x", {
      method: "POST",
      params: { propertyId: voco },
      body: { name: "Lobby", slug: "lobby", kind: "lobby" },
    });
    expect(zone.status).toBe(201);
    const prop = await call(propertiesRoute.POST, "/api/properties", {
      method: "POST",
      body: { slug: "new", name: "New Hotel" },
    });
    expect(prop.status).toBe(403);
  });
});

describe("Super Admin", () => {
  it("can create properties and see everything", async () => {
    await signInAs(await makeUser("super_admin"));
    const res = await call(propertiesRoute.POST, "/api/properties", {
      method: "POST",
      body: { slug: "third", name: "Third Hotel" },
    });
    expect(res.status).toBe(201);
    const list = await call(propertiesRoute.GET, "/api/properties");
    expect((list.json.items as unknown[]).length).toBe(3);
  });
});

describe("request hardening", () => {
  beforeEach(async () => {
    await signInAs(await makeUser("super_admin"));
  });

  it("blocks cross-origin mutations", async () => {
    const res = await call(propertiesRoute.POST, "/api/properties", {
      method: "POST",
      headers: { origin: "https://evil.example" },
      body: { slug: "evil", name: "Evil" },
    });
    expect(res.status).toBe(403);
  });

  it("rejects operator injection in bodies", async () => {
    const res = await call(venuesRoute.POST, "/x", {
      method: "POST",
      params: { propertyId: voco },
      body: { name: { $gt: "" } },
    });
    expect(res.status).toBe(400);
  });

  it("rejects malformed ids as not found", async () => {
    const res = await call(propertyRoute.GET, "/x", { params: { propertyId: "../../etc" } });
    expect(res.status).toBe(404);
  });

  it("rejects duplicated query params", async () => {
    const res = await call(usersRoute.GET, "/api/users?role=viewer&role=super_admin");
    expect(res.status).toBe(400);
  });
});
