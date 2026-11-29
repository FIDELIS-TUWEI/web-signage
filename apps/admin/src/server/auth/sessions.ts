import "server-only";
import { AUTH_LIMITS, type Role } from "@signage/shared";
import type { Types } from "mongoose";
import { pseudonymize, randomToken, sha256 } from "../crypto";
import { Session, User } from "../db/models";
import type { AuthContext } from "./types";

const IDLE_MS = AUTH_LIMITS.sessionIdleMinutes * 60_000;
const MAX_MS = AUTH_LIMITS.sessionMaxHours * 3_600_000;
/** Avoid a write on every request: only refresh lastActiveAt this often. */
const TOUCH_INTERVAL_MS = 60_000;

export async function createSession(
  userId: string,
  info: { ip?: string | null; userAgent?: string | null } = {},
): Promise<{ sessionId: string; expiresAt: Date }> {
  const sessionId = randomToken(32);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + MAX_MS);
  await Session.create({
    _id: sha256(sessionId),
    userId,
    createdAt: now,
    lastActiveAt: now,
    expiresAt,
    userAgent: info.userAgent ?? null,
    ipHash: info.ip && info.ip !== "unknown" ? pseudonymize(info.ip) : null,
  });
  return { sessionId, expiresAt };
}

/**
 * Resolve a session id into the current user. Enforces revocation, absolute
 * lifetime, idle timeout and account status on every request.
 */
export async function validateSession(
  sessionId: string | null | undefined,
): Promise<AuthContext | null> {
  if (!sessionId || typeof sessionId !== "string") return null;
  const id = sha256(sessionId);
  const session = await Session.findById(id).lean();
  if (!session || session.revokedAt) return null;

  const now = Date.now();
  if (session.expiresAt.getTime() <= now) return null;
  if (now - session.lastActiveAt.getTime() > IDLE_MS) {
    await Session.updateOne({ _id: id }, { $set: { revokedAt: new Date() } });
    return null;
  }

  const user = await User.findById(session.userId).select("+totp").lean();
  if (!user || user.status !== "active" || user.erasedAt) return null;

  if (now - session.lastActiveAt.getTime() > TOUCH_INTERVAL_MS) {
    await Session.updateOne({ _id: id }, { $set: { lastActiveAt: new Date(now) } });
  }

  return {
    sessionId,
    user: {
      id: user._id.toHexString(),
      email: user.email,
      name: user.name,
      role: user.role as Role,
      propertyIds: (user.propertyIds ?? []).map((p: Types.ObjectId) => p.toHexString()),
      totpEnabled: Boolean(user.totp?.enabled),
    },
  };
}

export async function revokeSession(sessionId: string): Promise<void> {
  await Session.updateOne({ _id: sha256(sessionId) }, { $set: { revokedAt: new Date() } });
}

/** Sign a user out everywhere (optionally keeping the caller's own session). */
export async function revokeAllSessions(userId: string, exceptSessionId?: string): Promise<number> {
  const filter: Record<string, unknown> = { userId, revokedAt: null };
  if (exceptSessionId) filter._id = { $ne: sha256(exceptSessionId) };
  const res = await Session.updateMany(filter, { $set: { revokedAt: new Date() } });
  return res.modifiedCount;
}
