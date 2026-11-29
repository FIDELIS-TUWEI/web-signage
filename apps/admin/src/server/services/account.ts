import "server-only";
import type { ChangePasswordInput } from "@signage/shared";
import { hashPassword, verifyPassword } from "../auth/password";
import { revokeAllSessions } from "../auth/sessions";
import { beginTotpSetup, checkTotp, confirmTotpSetup, disableTotp } from "../auth/totp";
import { Property, User } from "../db/models";
import { toPropertyDTO, toUserDTO } from "../dto";
import { ApiError } from "../http/errors";
import type { AuthedContext } from "../http/route";
import { enforceRateLimit, RATE_LIMITS } from "../rate-limit";

type Ctx = Pick<
  AuthedContext<Record<string, string>>,
  "user" | "audit" | "auth" | "propertyFilter"
>;

export async function getMe(ctx: Ctx) {
  const user = await User.findById(ctx.user.id).select("+totp").lean();
  if (!user) throw ApiError.unauthorized();
  const properties = await Property.find(ctx.propertyFilter("_id")).sort({ name: 1 }).lean();
  return { user: toUserDTO(user), properties: properties.map(toPropertyDTO) };
}

async function loadWithSecrets(userId: string) {
  const user = await User.findById(userId).select("+passwordHash +totp");
  if (!user) throw ApiError.unauthorized();
  return user;
}

export async function changePassword(ctx: Ctx, input: ChangePasswordInput) {
  await enforceRateLimit(RATE_LIMITS.accountByUser, ctx.user.id);
  const user = await loadWithSecrets(ctx.user.id);
  if (!(await verifyPassword(input.currentPassword, user.passwordHash))) {
    throw ApiError.badRequest("Your current password is incorrect");
  }
  user.passwordHash = await hashPassword(input.newPassword);
  user.passwordChangedAt = new Date();
  await user.save();
  const signedOut = await revokeAllSessions(ctx.user.id, ctx.auth.sessionId);
  await ctx.audit({
    action: "account.password_change",
    entity: { type: "user", id: user._id, label: user.email },
    propertyIds: user.propertyIds ?? [],
    meta: { otherSessionsSignedOut: signedOut },
  });
}

export async function startTotp(ctx: Ctx) {
  const { otpauthUri, qrDataUrl, secret } = await beginTotpSetup(ctx.user.id, ctx.user.email);
  return { otpauthUri, qrDataUrl, secret };
}

export async function confirmTotp(ctx: Ctx, code: string) {
  await enforceRateLimit(RATE_LIMITS.totpByUser, ctx.user.id);
  await confirmTotpSetup(ctx.user.id, code);
  await ctx.audit({
    action: "account.totp_enable",
    entity: { type: "user", id: ctx.user.id, label: ctx.user.email },
  });
}

export async function turnOffTotp(ctx: Ctx, input: { password: string; code: string }) {
  await enforceRateLimit(RATE_LIMITS.totpByUser, ctx.user.id);
  const user = await loadWithSecrets(ctx.user.id);
  if (!user.totp?.enabled || !user.totp.secretEnc)
    throw ApiError.badRequest("Two-factor authentication is not enabled");
  const okPassword = await verifyPassword(input.password, user.passwordHash);
  const okCode = (await checkTotp(user.totp.secretEnc, input.code, user.totp.lastTimeStep ?? 0))
    .valid;
  if (!okPassword || !okCode) throw ApiError.badRequest("Password or code is incorrect");
  await disableTotp(ctx.user.id);
  await ctx.audit({
    action: "account.totp_disable",
    entity: { type: "user", id: ctx.user.id, label: ctx.user.email },
  });
}

export async function signOutOtherSessions(ctx: Ctx) {
  const count = await revokeAllSessions(ctx.user.id, ctx.auth.sessionId);
  await ctx.audit({
    action: "account.sessions_revoked",
    entity: { type: "user", id: ctx.user.id, label: ctx.user.email },
    meta: { count },
  });
  return count;
}
