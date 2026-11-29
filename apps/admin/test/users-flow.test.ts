import { describe, expect, it } from "vitest";
import * as meRoute from "@/app/api/me/route";
import * as passwordRoute from "@/app/api/me/password/route";
import * as acceptRoute from "@/app/api/public/invite/route";
import * as resetRoute from "@/app/api/public/password-reset/route";
import * as resetLinkRoute from "@/app/api/users/[userId]/reset-link/route";
import * as userRoute from "@/app/api/users/[userId]/route";
import * as usersRoute from "@/app/api/users/route";
import { authenticate } from "@/server/auth/login";
import { AuditLog, User } from "@/server/db/models";
import { call, makeProperty, makeUser, PASSWORD, signInAs } from "./helpers";

const tokenFrom = (url: string) => url.split("/").pop()!;
const NEW_PASSWORD = "a much better passphrase 2026";

describe("invite → accept → login", () => {
  it("works end to end and the link is single-use", async () => {
    const voco = (await makeProperty("voco")).id;
    await signInAs(await makeUser("it_manager", [voco]));
    const inv = await call(usersRoute.POST, "/api/users", {
      method: "POST",
      body: {
        email: "Editor@Example.test",
        name: "Placeholder",
        role: "content_editor",
        propertyIds: [voco],
      },
    });
    expect(inv.status).toBe(201);
    const token = tokenFrom((inv.json.link as { url: string }).url);

    const accept = await call(acceptRoute.POST, "/api/public/invite", {
      method: "POST",
      body: { token, name: "Grace Wanjiru", password: NEW_PASSWORD },
    });
    expect(accept.status).toBe(200);
    expect(accept.json.email).toBe("editor@example.test");

    const again = await call(acceptRoute.POST, "/api/public/invite", {
      method: "POST",
      body: { token, name: "Someone Else", password: NEW_PASSWORD },
    });
    expect(again.status).toBe(410);

    await expect(
      authenticate(
        { email: "editor@example.test", password: NEW_PASSWORD },
        { ip: "1.1.1.1", userAgent: null },
      ),
    ).resolves.toHaveProperty("sessionId");
    expect(await AuditLog.exists({ action: "user.invite_accepted" })).not.toBeNull();
  });

  it("rejects weak passwords", async () => {
    const res = await call(acceptRoute.POST, "/api/public/invite", {
      method: "POST",
      body: { token: "x".repeat(43), name: "Someone", password: "short" },
    });
    expect(res.status).toBe(400);
  });
});

describe("password reset by an admin link", () => {
  it("resets the password and signs the user out everywhere", async () => {
    const voco = (await makeProperty("voco")).id;
    const editor = await makeUser("content_editor", [voco]);
    const { sessionId: editorSession } = await authenticate(
      { email: editor.email, password: PASSWORD },
      { ip: "1.1.1.1", userAgent: null },
    );

    await signInAs(await makeUser("it_manager", [voco]));
    const link = await call(resetLinkRoute.POST, "/x", {
      method: "POST",
      params: { userId: editor.id },
    });
    expect(link.status).toBe(200);

    const reset = await call(resetRoute.POST, "/api/public/password-reset", {
      method: "POST",
      body: { token: tokenFrom(link.json.url as string), password: NEW_PASSWORD },
    });
    expect(reset.status).toBe(200);

    const { validateSession } = await import("@/server/auth/sessions");
    expect(await validateSession(editorSession)).toBeNull();
  });
});

describe("account", () => {
  it("returns the current user and their properties", async () => {
    const voco = (await makeProperty("voco")).id;
    await makeProperty("argyle");
    const u = await makeUser("viewer", [voco]);
    await signInAs(u);
    const res = await call(meRoute.GET, "/api/me");
    expect(res.status).toBe(200);
    expect((res.json.user as { email: string }).email).toBe(u.email);
    expect((res.json.properties as { id: string }[]).map((p) => p.id)).toEqual([voco]);
    // No secrets ever leave the API.
    expect(res.text).not.toMatch(/passwordHash|secretEnc|totp"\s*:\s*\{/);
  });

  it("changing password keeps this session and ends the others", async () => {
    const u = await makeUser("viewer", []);
    const other = await authenticate(
      { email: u.email, password: PASSWORD },
      { ip: "1.1.1.1", userAgent: null },
    );
    const current = await signInAs(u);
    const res = await call(passwordRoute.POST, "/x", {
      method: "POST",
      body: { currentPassword: PASSWORD, newPassword: NEW_PASSWORD },
    });
    expect(res.status).toBe(204);
    const { validateSession } = await import("@/server/auth/sessions");
    expect(await validateSession(current)).not.toBeNull();
    expect(await validateSession(other.sessionId)).toBeNull();
  });
});

describe("disable and erase", () => {
  it("disabling a user revokes their sessions immediately", async () => {
    const voco = (await makeProperty("voco")).id;
    const editor = await makeUser("content_editor", [voco]);
    const editorSession = await signInAs(editor);
    await signInAs(await makeUser("it_manager", [voco]));
    const res = await call(userRoute.PATCH, "/x", {
      method: "PATCH",
      params: { userId: editor.id },
      body: { status: "disabled" },
    });
    expect(res.status).toBe(200);
    const { validateSession } = await import("@/server/auth/sessions");
    expect(await validateSession(editorSession)).toBeNull();
  });

  it("erasure removes personal data but keeps the audit trail", async () => {
    const voco = (await makeProperty("voco")).id;
    const editor = await makeUser("content_editor", [voco]);
    await authenticate(
      { email: editor.email, password: PASSWORD },
      { ip: "1.1.1.1", userAgent: null },
    );
    await signInAs(await makeUser("super_admin"));
    const res = await call(userRoute.DELETE, "/x", {
      method: "DELETE",
      params: { userId: editor.id },
    });
    expect(res.status).toBe(204);

    const doc = await User.findById(editor.id).lean();
    expect(doc?.email).not.toBe(editor.email);
    expect(doc?.name).toBe("Erased user");
    const logs = await AuditLog.find({ "actor.id": doc!._id }).lean();
    expect(logs.length).toBeGreaterThan(0);
    expect(JSON.stringify(logs)).not.toContain(editor.email);
    expect(JSON.stringify(logs)).not.toContain(editor.name);
  });
});
