import "server-only";
import { AUTH_LIMITS } from "@signage/shared";
import { randomToken, sha256 } from "../crypto";
import { AuthToken } from "../db/models";
import { env } from "../env";
import { ApiError } from "../http/errors";

export type OneTimeLinkType = "invite" | "reset";

const TTL_HOURS: Record<OneTimeLinkType, number> = {
  invite: AUTH_LIMITS.inviteTtlHours,
  reset: AUTH_LIMITS.resetTtlHours,
};
const PATHS: Record<OneTimeLinkType, string> = { invite: "/invite", reset: "/reset-password" };

/**
 * Issue a single-use link. There is no email delivery yet: the admin copies
 * the link and shares it through a trusted channel. Any earlier unused link of
 * the same type for this user is invalidated.
 */
export async function issueOneTimeLink(
  type: OneTimeLinkType,
  userId: string,
  createdBy: string | null,
) {
  await AuthToken.updateMany({ userId, type, usedAt: null }, { $set: { usedAt: new Date() } });
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + TTL_HOURS[type] * 3_600_000);
  await AuthToken.create({ type, tokenHash: sha256(token), userId, createdBy, expiresAt });
  const url = `${env().APP_URL.replace(/\/$/, "")}${PATHS[type]}/${token}`;
  return { url, expiresAt };
}

/** Atomically mark a link used. Throws the same error for unknown, used and expired links. */
export async function consumeOneTimeLink(type: OneTimeLinkType, token: string) {
  const doc = await AuthToken.findOneAndUpdate(
    { tokenHash: sha256(token), type, usedAt: null, expiresAt: { $gt: new Date() } },
    { $set: { usedAt: new Date() } },
    { returnDocument: "after" },
  ).lean();
  if (!doc)
    throw new ApiError(
      410,
      "link_invalid",
      "This link is invalid or has expired. Ask your administrator for a new one.",
    );
  return { userId: doc.userId.toHexString() };
}

/** Non-consuming check, used to render the accept-invite / reset page. */
export async function peekOneTimeLink(type: OneTimeLinkType, token: string) {
  const doc = await AuthToken.findOne({
    tokenHash: sha256(token),
    type,
    usedAt: null,
    expiresAt: { $gt: new Date() },
  }).lean();
  return doc ? { userId: doc.userId.toHexString(), expiresAt: doc.expiresAt } : null;
}
