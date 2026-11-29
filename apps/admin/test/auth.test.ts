import { AUTH_LIMITS } from "@signage/shared";
import { generate, generateSecret } from "otplib";
import { describe, expect, it } from "vitest";
import { authenticate, LoginError } from "@/server/auth/login";
import { revokeSession, validateSession } from "@/server/auth/sessions";
import { encryptSecret } from "@/server/crypto";
import { AuditLog, Session, User } from "@/server/db/models";
import { sha256 } from "@/server/crypto";
import { makeProperty, makeUser, PASSWORD } from "./helpers";

const info = { ip: "10.1.1.1", userAgent: "vitest" };

async function expectLoginError(p: Promise<unknown>, code: string) {
  await expect(p).rejects.toBeInstanceOf(LoginError);
  await p.catch((e: LoginError) => expect(e.code).toBe(code));
}

describe("login", () => {
  it("issues a server-side session and audits the login", async () => {
    const prop = await makeProperty("voco");
    const user = await makeUser("content_editor", [prop.id]);
    const { sessionId, userId } = await authenticate(
      { email: user.email, password: PASSWORD },
      info,
    );
    expect(userId).toBe(user.id);
    const ctx = await validateSession(sessionId);
    expect(ctx?.user.role).toBe("content_editor");
    expect(ctx?.user.propertyIds).toEqual([prop.id]);
    // Only the hash of the session id is stored.
    expect(await Session.exists({ _id: sessionId })).toBeNull();
    expect(await Session.exists({ _id: sha256(sessionId) })).not.toBeNull();
    const log = await AuditLog.findOne({ action: "auth.login" }).lean();
    expect(log?.actor.label).toBe(user.name);
    expect(log?.propertyIds.map(String)).toEqual([prop.id]);
  });

  it("rejects unknown emails and wrong passwords with the same generic error", async () => {
    const user = await makeUser("viewer", []);
    await expectLoginError(
      authenticate({ email: "nobody@example.test", password: PASSWORD }, info),
      "invalid_credentials",
    );
    await expectLoginError(
      authenticate({ email: user.email, password: "wrong password!!" }, info),
      "invalid_credentials",
    );
    const unknown = await AuditLog.findOne({
      action: "auth.login_failed",
      "meta.reason": "unknown_email",
    }).lean();
    // DPA: the unknown email is stored only as a keyed hash.
    expect(JSON.stringify(unknown)).not.toContain("nobody@example.test");
  });

  it("locks the account after repeated failures", async () => {
    const user = await makeUser("viewer", []);
    for (let i = 0; i < AUTH_LIMITS.maxFailedLogins; i++) {
      await expectLoginError(
        authenticate({ email: user.email, password: "wrong password!!" }, info),
        "invalid_credentials",
      );
    }
    // Correct password is now refused while locked.
    await expectLoginError(authenticate({ email: user.email, password: PASSWORD }, info), "locked");
    expect(await AuditLog.exists({ action: "user.locked" })).not.toBeNull();
  });

  it("refuses disabled and invited users", async () => {
    const disabled = await makeUser("viewer", [], { status: "disabled" });
    const invited = await makeUser("viewer", [], { status: "invited" });
    await expectLoginError(
      authenticate({ email: disabled.email, password: PASSWORD }, info),
      "invalid_credentials",
    );
    await expectLoginError(
      authenticate({ email: invited.email, password: PASSWORD }, info),
      "invalid_credentials",
    );
  });

  it("rate-limits login attempts per IP", async () => {
    const user = await makeUser("viewer", []);
    const ip = { ip: "10.9.9.9", userAgent: null };
    for (let i = 0; i < 20; i++) {
      await authenticate({ email: `x${i}@example.test`, password: "whatever!!" }, ip).catch(
        () => undefined,
      );
    }
    await expectLoginError(
      authenticate({ email: user.email, password: PASSWORD }, ip),
      "rate_limited",
    );
  });

  it("requires a valid, non-replayed TOTP code when 2FA is on", async () => {
    const secret = generateSecret();
    const user = await makeUser("it_manager", [], {
      totp: {
        enabled: true,
        secretEnc: encryptSecret(secret),
        pendingSecretEnc: null,
        lastTimeStep: 0,
      },
    });
    await expectLoginError(
      authenticate({ email: user.email, password: PASSWORD }, info),
      "totp_required",
    );
    await expectLoginError(
      authenticate({ email: user.email, password: PASSWORD, totp: "000000" }, info),
      "invalid_totp",
    );
    const code = await generate({ secret });
    await expect(
      authenticate({ email: user.email, password: PASSWORD, totp: code }, info),
    ).resolves.toHaveProperty("sessionId");
    // Same code cannot be used twice.
    await expectLoginError(
      authenticate({ email: user.email, password: PASSWORD, totp: code }, info),
      "invalid_totp",
    );
  });
});

describe("sessions", () => {
  it("rejects revoked sessions", async () => {
    const user = await makeUser("viewer", []);
    const { sessionId } = await authenticate({ email: user.email, password: PASSWORD }, info);
    await revokeSession(sessionId);
    expect(await validateSession(sessionId)).toBeNull();
  });

  it("expires idle sessions", async () => {
    const user = await makeUser("viewer", []);
    const { sessionId } = await authenticate({ email: user.email, password: PASSWORD }, info);
    const stale = new Date(Date.now() - (AUTH_LIMITS.sessionIdleMinutes + 1) * 60_000);
    await Session.updateOne({ _id: sha256(sessionId) }, { $set: { lastActiveAt: stale } });
    expect(await validateSession(sessionId)).toBeNull();
  });

  it("drops sessions of users who were disabled", async () => {
    const user = await makeUser("viewer", []);
    const { sessionId } = await authenticate({ email: user.email, password: PASSWORD }, info);
    await User.updateOne({ _id: user.id }, { $set: { status: "disabled" } });
    expect(await validateSession(sessionId)).toBeNull();
  });

  it("ignores garbage session ids", async () => {
    expect(await validateSession("")).toBeNull();
    expect(await validateSession("not-a-session")).toBeNull();
  });
});
