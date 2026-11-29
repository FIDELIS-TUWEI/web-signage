import { type Role, ROLES } from "./constants";

/**
 * Every permission the API checks. Route handlers declare which one they need;
 * the UI uses the same map only to hide controls — the server is the authority.
 */
export const PERMISSIONS = [
  "property:manage",
  "settings:manage",
  "zone:manage",
  "user:read",
  "user:manage",
  "content:read",
  "content:write",
  "content:publish",
  "media:read",
  "media:write",
  "media:delete",
  "screen:read",
  "screen:manage",
  "screen:command",
  "release:read",
  "release:manage",
  "audit:read",
  "audit:export",
  "preview:view",
  "dashboard:view",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const VIEWER: readonly Permission[] = [
  "content:read",
  "media:read",
  "screen:read",
  "preview:view",
  "dashboard:view",
];

const CONTENT_EDITOR: readonly Permission[] = [
  ...VIEWER,
  "content:write",
  "content:publish",
  "media:write",
  "media:delete",
];

const IT_MANAGER: readonly Permission[] = [
  ...CONTENT_EDITOR,
  "zone:manage",
  "user:read",
  "user:manage",
  "screen:manage",
  "screen:command",
  "release:read",
  "release:manage",
  "audit:read",
  "audit:export",
];

export const ROLE_PERMISSIONS: Record<Role, ReadonlySet<Permission>> = {
  super_admin: new Set(PERMISSIONS),
  it_manager: new Set(IT_MANAGER),
  content_editor: new Set(CONTENT_EDITOR),
  viewer: new Set(VIEWER),
};

export function can(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.has(permission) ?? false;
}

/** Super Admins see every property; everyone else only their assigned ones. */
export function hasGlobalPropertyAccess(role: Role): boolean {
  return role === "super_admin";
}

/** Lower number = more privileged. */
const RANK: Record<Role, number> = { super_admin: 0, it_manager: 1, content_editor: 2, viewer: 3 };

/** Roles an actor may grant when inviting or editing a user. */
export function assignableRoles(actor: Role): Role[] {
  if (actor === "super_admin") return [...ROLES];
  if (actor === "it_manager") return ["content_editor", "viewer"];
  return [];
}

/** Whether `actor` may modify an existing user who currently holds `target`. */
export function canManageRole(actor: Role, target: Role): boolean {
  if (!can(actor, "user:manage")) return false;
  if (actor === "super_admin") return true;
  return RANK[target] > RANK[actor];
}
