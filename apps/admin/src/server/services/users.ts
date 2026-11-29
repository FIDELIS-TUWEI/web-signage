import "server-only";
import {
  assignableRoles,
  canManageRole,
  hasGlobalPropertyAccess,
  type InviteUserInput,
  type Role,
  type UpdateUserInput,
  type UserDTO,
} from "@signage/shared";
import { Types } from "mongoose";
import { recordAudit } from "../audit/audit";
import { consumeOneTimeLink, issueOneTimeLink } from "../auth/one-time-links";
import { hashPassword } from "../auth/password";
import { revokeAllSessions } from "../auth/sessions";
import { disableTotp } from "../auth/totp";
import type { AuthUser } from "../auth/types";
import { AuditLog, AuthToken, Property, User, type UserDoc } from "../db/models";
import { toUserDTO } from "../dto";
import { ApiError } from "../http/errors";
import type { AuthedContext } from "../http/route";

type Ctx = Pick<AuthedContext<Record<string, string>>, "user" | "audit">;

const oid = (id: string) => new Types.ObjectId(id);

/** Users an actor may see: everyone for super admins; for others, users sharing a property. */
export function visibleUsersFilter(actor: AuthUser): Record<string, unknown> {
  if (hasGlobalPropertyAccess(actor.role)) return {};
  return { propertyIds: { $in: actor.propertyIds.map(oid) } };
}

export async function listUsers(
  actor: AuthUser,
  q: { q?: string; role?: Role; status?: string; propertyId?: string },
): Promise<UserDTO[]> {
  const filter: Record<string, unknown> = { ...visibleUsersFilter(actor), erasedAt: null };
  if (q.role) filter.role = q.role;
  if (q.status) filter.status = q.status;
  if (q.propertyId) {
    if (!hasGlobalPropertyAccess(actor.role) && !actor.propertyIds.includes(q.propertyId))
      return [];
    filter.propertyIds = oid(q.propertyId);
  }
  if (q.q) {
    const rx = new RegExp(q.q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filter.$or = [{ name: rx }, { email: rx }];
  }
  const users = await User.find(filter).select("+totp").sort({ name: 1 }).limit(500).lean();
  return users.map(toUserDTO);
}

async function loadVisible(actor: AuthUser, id: string) {
  if (!Types.ObjectId.isValid(id)) throw ApiError.notFound();
  const user = await User.findOne({
    _id: oid(id),
    erasedAt: null,
    ...visibleUsersFilter(actor),
  }).select("+totp");
  if (!user) throw ApiError.notFound();
  return user;
}

export async function getUser(actor: AuthUser, id: string): Promise<UserDTO> {
  return toUserDTO(await loadVisible(actor, id));
}

/** Load a user the actor is allowed to modify (never themselves — use /api/me). */
async function loadManageable(actor: AuthUser, id: string) {
  const user = await loadVisible(actor, id);
  if (user._id.toHexString() === actor.id)
    throw ApiError.forbidden("Use your account page to change your own details");
  if (!canManageRole(actor.role, user.role as Role)) throw ApiError.forbidden();
  return user;
}

async function assertPropertiesExist(ids: string[]) {
  if (!ids.length) return;
  const count = await Property.countDocuments({ _id: { $in: ids.map(oid) } });
  if (count !== new Set(ids).size) throw ApiError.badRequest("Unknown property");
}

/**
 * Resolve the property list for a user being created or edited.
 * IT managers can only grant/revoke their own properties; assignments to
 * properties outside their scope are preserved untouched.
 */
function resolvePropertyIds(
  actor: AuthUser,
  role: Role,
  requested: string[],
  existing: string[] = [],
): string[] {
  if (role === "super_admin") return [];
  const unique = [...new Set(requested)];
  let result: string[];
  if (hasGlobalPropertyAccess(actor.role)) {
    result = unique;
  } else {
    const outOfScope = unique.filter((p) => !actor.propertyIds.includes(p));
    if (outOfScope.length) throw ApiError.forbidden("You can only assign your own properties");
    const preserved = existing.filter((p) => !actor.propertyIds.includes(p));
    result = [...new Set([...preserved, ...unique])];
  }
  if (!result.length) throw ApiError.badRequest("Assign at least one property");
  return result;
}

function assertAssignable(actor: AuthUser, role: Role) {
  if (!assignableRoles(actor.role).includes(role))
    throw ApiError.forbidden("You can't assign that role");
}

export async function inviteUser(ctx: Ctx, input: InviteUserInput) {
  const { user: actor } = ctx;
  assertAssignable(actor, input.role);
  const propertyIds = resolvePropertyIds(actor, input.role, input.propertyIds);
  await assertPropertiesExist(propertyIds);

  if (await User.exists({ email: input.email }))
    throw ApiError.conflict("A user with that email already exists");

  const created = await User.create({
    email: input.email,
    name: input.name,
    role: input.role,
    propertyIds: propertyIds.map(oid),
    status: "invited",
    invitedBy: oid(actor.id),
  });
  const link = await issueOneTimeLink("invite", created._id.toHexString(), actor.id);
  const dto = toUserDTO(created);
  await ctx.audit({
    action: "user.invite",
    entity: { type: "user", id: created._id, label: created.email },
    propertyIds,
    after: dto,
  });
  return { user: dto, link: { url: link.url, expiresAt: link.expiresAt.toISOString() } };
}

export async function updateUser(ctx: Ctx, id: string, input: UpdateUserInput): Promise<UserDTO> {
  const { user: actor } = ctx;
  const user = await loadManageable(actor, id);
  const before = toUserDTO(user);
  const role = (input.role ?? user.role) as Role;
  if (input.role && input.role !== user.role) assertAssignable(actor, input.role);

  if (input.propertyIds !== undefined || input.role !== undefined) {
    const existing: string[] = (user.propertyIds ?? []).map((p: Types.ObjectId) => p.toHexString());
    const requested =
      input.propertyIds ??
      // Role change only: keep the current scope (IT managers: only the part they control).
      (hasGlobalPropertyAccess(actor.role)
        ? existing
        : existing.filter((p) => actor.propertyIds.includes(p)));
    const next = resolvePropertyIds(actor, role, requested, existing);
    await assertPropertiesExist(next);
    user.propertyIds = next.map(oid);
  }
  if (input.name) user.name = input.name;
  if (input.role) user.role = input.role;

  let revoke = false;
  if (input.status === "disabled" && user.status !== "disabled") {
    user.status = "disabled";
    revoke = true;
  } else if (input.status === "active") {
    if (user.status === "invited")
      throw ApiError.badRequest("This user hasn't accepted their invite yet");
    user.status = "active";
    user.failedLoginCount = 0;
    user.lockedUntil = null;
  }

  await user.save();
  if (revoke) await revokeAllSessions(user._id.toHexString());
  const after = toUserDTO(user);
  await ctx.audit({
    action: input.status === "disabled" ? "user.disable" : "user.update",
    entity: { type: "user", id: user._id, label: user.email },
    propertyIds: [...before.propertyIds, ...after.propertyIds],
    before,
    after,
  });
  return after;
}

export async function issueUserLink(ctx: Ctx, id: string, type: "invite" | "reset") {
  const user = await loadManageable(ctx.user, id);
  if (type === "invite" && user.status !== "invited")
    throw ApiError.badRequest("This user has already joined");
  if (type === "reset" && user.status !== "active")
    throw ApiError.badRequest("Re-enable this user first");
  const link = await issueOneTimeLink(type, user._id.toHexString(), ctx.user.id);
  await ctx.audit({
    action: type === "invite" ? "user.invite_link" : "user.reset_link",
    entity: { type: "user", id: user._id, label: user.email },
    propertyIds: user.propertyIds ?? [],
    meta: { expiresAt: link.expiresAt },
  });
  return { url: link.url, expiresAt: link.expiresAt.toISOString() };
}

export async function resetUserTotp(ctx: Ctx, id: string) {
  const user = await loadManageable(ctx.user, id);
  await disableTotp(user._id.toHexString());
  await ctx.audit({
    action: "user.totp_reset",
    entity: { type: "user", id: user._id, label: user.email },
    propertyIds: user.propertyIds ?? [],
  });
}

export async function revokeUserSessions(ctx: Ctx, id: string) {
  const user = await loadManageable(ctx.user, id);
  const count = await revokeAllSessions(user._id.toHexString());
  await ctx.audit({
    action: "user.sessions_revoked",
    entity: { type: "user", id: user._id, label: user.email },
    propertyIds: user.propertyIds ?? [],
    meta: { count },
  });
}

/**
 * Right to erasure (Kenya DPA s.40): remove personal data but keep the record
 * so the audit trail stays intact (actions are then attributed to "Erased user").
 */
export async function eraseUser(ctx: Ctx, id: string) {
  const user = await loadManageable(ctx.user, id);
  const uid = user._id;
  const propertyIds = user.propertyIds ?? [];
  const role = user.role;
  await User.updateOne(
    { _id: uid },
    {
      $set: {
        name: "Erased user",
        email: `erased-${uid.toHexString()}@invalid.local`,
        passwordHash: null,
        status: "disabled",
        erasedAt: new Date(),
        totp: { enabled: false, secretEnc: null, pendingSecretEnc: null, lastTimeStep: 0 },
      },
    },
  );
  await revokeAllSessions(uid.toHexString());
  await AuthToken.deleteMany({ userId: uid });
  await AuditLog.updateMany({ "actor.id": uid }, { $set: { "actor.label": "Erased user" } });
  await AuditLog.updateMany(
    { "entity.type": "user", "entity.id": uid },
    { $set: { "entity.label": "Erased user" } },
  );
  await ctx.audit({
    action: "user.erase",
    entity: { type: "user", id: uid, label: "Erased user" },
    propertyIds,
    meta: { role },
  });
}

// ── Public flows (no session) ───────────────────────────────────────────────

function selfActor(user: Pick<UserDoc, "name"> & { _id: Types.ObjectId }) {
  return { type: "user" as const, id: user._id.toHexString(), label: user.name };
}

export async function acceptInvite(
  input: { token: string; name: string; password: string },
  ip: string,
) {
  const { userId } = await consumeOneTimeLink("invite", input.token);
  const user = await User.findById(userId);
  if (!user || user.status !== "invited" || user.erasedAt) {
    throw new ApiError(410, "link_invalid", "This invite is no longer valid");
  }
  user.name = input.name;
  user.passwordHash = await hashPassword(input.password);
  user.passwordChangedAt = new Date();
  user.status = "active";
  await user.save();
  await recordAudit({
    actor: selfActor(user),
    action: "user.invite_accepted",
    entity: { type: "user", id: user._id, label: user.email },
    propertyIds: user.propertyIds ?? [],
    ip,
  });
  return { email: user.email };
}

export async function resetPassword(input: { token: string; password: string }, ip: string) {
  const { userId } = await consumeOneTimeLink("reset", input.token);
  const user = await User.findById(userId);
  if (!user || user.status !== "active" || user.erasedAt) {
    throw new ApiError(410, "link_invalid", "This link is no longer valid");
  }
  user.passwordHash = await hashPassword(input.password);
  user.passwordChangedAt = new Date();
  user.failedLoginCount = 0;
  user.lockedUntil = null;
  await user.save();
  await revokeAllSessions(user._id.toHexString());
  await recordAudit({
    actor: selfActor(user),
    action: "user.password_reset",
    entity: { type: "user", id: user._id, label: user.email },
    propertyIds: user.propertyIds ?? [],
    ip,
  });
  return { email: user.email };
}
