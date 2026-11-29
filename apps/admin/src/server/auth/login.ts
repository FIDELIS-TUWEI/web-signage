import "server-only";
import { AUTH_LIMITS, loginSchema } from "@signage/shared";
import { recordAudit, SYSTEM_ACTOR } from "../audit/audit";
import { pseudonymize } from "../crypto";
import { User } from "../db/models";
import { ApiError } from "../http/errors";
import { enforceRateLimit, RATE_LIMITS } from "../rate-limit";
import { verifyPassword } from "./password";
import { createSession } from "./sessions";
import { checkTotp } from "./totp";

/** Codes surface in the login URL, so they stay generic. */
export type LoginErrorCode =
  "invalid_credentials" | "totp_required" | "invalid_totp" | "locked" | "rate_limited";

export class LoginError extends Error {
  constructor(public readonly code: LoginErrorCode) {
    super(code);
    this.name = "LoginError";
  }
}

export interface LoginRequestInfo {
  ip: string;
  userAgent: string | null;
}

/**
 * Full credential check: rate limit → lookup → lockout → password → TOTP →
 * session. Every outcome is audited. Used by the Auth.js Credentials provider.
 */
export async function authenticate(
  raw: unknown,
  info: LoginRequestInfo,
): Promise<{ userId: string; sessionId: string }> {
  try {
    await enforceRateLimit(RATE_LIMITS.loginByIp, info.ip);
  } catch (err) {
    if (err instanceof ApiError && err.status === 429) {
      await recordAudit({
        actor: SYSTEM_ACTOR,
        action: "auth.rate_limited",
        entity: { type: "auth" },
        ip: info.ip,
      });
      throw new LoginError("rate_limited");
    }
    throw err;
  }

  const parsed = loginSchema.safeParse(raw);
  if (!parsed.success) throw new LoginError("invalid_credentials");
  const { email, password, totp } = parsed.data;

  const user = await User.findOne({ email }).select("+passwordHash +totp");

  if (!user || user.status !== "active" || user.erasedAt) {
    await verifyPassword(password, null); // constant-ish timing
    await recordAudit({
      actor: SYSTEM_ACTOR,
      action: "auth.login_failed",
      entity: { type: "user", id: user?._id ?? null },
      meta: {
        reason: user ? `status_${user.status}` : "unknown_email",
        emailHash: pseudonymize(email),
      },
      ip: info.ip,
    });
    throw new LoginError("invalid_credentials");
  }

  const actor = { type: "user" as const, id: user._id.toHexString(), label: user.name };
  const entity = { type: "user", id: user._id, label: user.email };
  const propertyIds = user.propertyIds ?? [];

  if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
    await recordAudit({
      actor,
      action: "auth.login_blocked",
      entity,
      propertyIds,
      meta: { reason: "locked" },
      ip: info.ip,
    });
    throw new LoginError("locked");
  }

  const registerFailure = async (reason: string) => {
    const count = (user.failedLoginCount ?? 0) + 1;
    const lock = count >= AUTH_LIMITS.maxFailedLogins;
    user.failedLoginCount = lock ? 0 : count;
    user.lockedUntil = lock
      ? new Date(Date.now() + AUTH_LIMITS.lockoutMinutes * 60_000)
      : user.lockedUntil;
    await user.save();
    await recordAudit({
      actor,
      action: "auth.login_failed",
      entity,
      propertyIds,
      meta: { reason, attempt: count },
      ip: info.ip,
    });
    if (lock) {
      await recordAudit({
        actor: SYSTEM_ACTOR,
        action: "user.locked",
        entity,
        propertyIds,
        meta: { minutes: AUTH_LIMITS.lockoutMinutes },
        ip: info.ip,
      });
    }
  };

  if (!(await verifyPassword(password, user.passwordHash))) {
    await registerFailure("bad_password");
    throw new LoginError("invalid_credentials");
  }

  if (user.totp?.enabled && user.totp.secretEnc) {
    if (!totp) throw new LoginError("totp_required");
    await enforceRateLimit(RATE_LIMITS.totpByUser, user._id.toHexString()).catch(() => {
      throw new LoginError("rate_limited");
    });
    const res = await checkTotp(user.totp.secretEnc, totp, user.totp.lastTimeStep ?? 0);
    if (!res.valid) {
      await registerFailure("bad_totp");
      throw new LoginError("invalid_totp");
    }
    user.set("totp.lastTimeStep", res.timeStep);
  }

  user.failedLoginCount = 0;
  user.lockedUntil = null;
  user.lastLoginAt = new Date();
  await user.save();

  const { sessionId } = await createSession(user._id.toHexString(), info);
  await recordAudit({
    actor,
    action: "auth.login",
    entity,
    propertyIds,
    meta: { totp: Boolean(user.totp?.enabled) },
    ip: info.ip,
  });
  return { userId: user._id.toHexString(), sessionId };
}
