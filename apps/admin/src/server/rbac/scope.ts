import "server-only";
import { can, hasGlobalPropertyAccess, type Permission } from "@signage/shared";
import { Types } from "mongoose";
import type { AuthUser } from "../auth/types";
import { ApiError } from "../http/errors";

export function canAccessProperty(
  user: AuthUser,
  propertyId: string | Types.ObjectId | null | undefined,
): boolean {
  if (!propertyId) return false;
  if (hasGlobalPropertyAccess(user.role)) return true;
  const id = typeof propertyId === "string" ? propertyId : propertyId.toHexString();
  return user.propertyIds.includes(id);
}

/** 404 (not 403) for out-of-scope resources so their existence isn't revealed. */
export function assertPropertyAccess(
  user: AuthUser,
  propertyId: string | Types.ObjectId | null | undefined,
): void {
  if (!canAccessProperty(user, propertyId)) throw ApiError.notFound();
}

export function assertPermission(user: AuthUser, permission: Permission): void {
  if (!can(user.role, permission)) throw ApiError.forbidden();
}

/** Mongo filter limiting a query to the user's properties (no-op for super admins). */
export function propertyFilter(user: AuthUser, field = "propertyId"): Record<string, unknown> {
  if (hasGlobalPropertyAccess(user.role)) return {};
  return { [field]: { $in: user.propertyIds.map((id) => new Types.ObjectId(id)) } };
}
