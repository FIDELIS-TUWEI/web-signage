import { describe, expect, it } from "vitest";
import { assignableRoles, can, canManageRole, PERMISSIONS } from "../src/rbac";

describe("RBAC matrix", () => {
  it("super admin has every permission", () => {
    for (const p of PERMISSIONS) expect(can("super_admin", p)).toBe(true);
  });

  it("IT manager cannot manage properties or global settings", () => {
    expect(can("it_manager", "property:manage")).toBe(false);
    expect(can("it_manager", "settings:manage")).toBe(false);
    expect(can("it_manager", "user:manage")).toBe(true);
    expect(can("it_manager", "release:manage")).toBe(true);
    expect(can("it_manager", "screen:command")).toBe(true);
  });

  it("content editor cannot reach users, screen management, releases or audit", () => {
    for (const p of [
      "user:read",
      "user:manage",
      "screen:manage",
      "screen:command",
      "release:read",
      "release:manage",
      "audit:read",
      "audit:export",
      "zone:manage",
      "property:manage",
    ] as const) {
      expect(can("content_editor", p)).toBe(false);
    }
    expect(can("content_editor", "content:publish")).toBe(true);
  });

  it("viewer is read-only plus preview", () => {
    expect(can("viewer", "content:read")).toBe(true);
    expect(can("viewer", "preview:view")).toBe(true);
    expect(can("viewer", "content:write")).toBe(false);
    expect(can("viewer", "content:publish")).toBe(false);
    expect(can("viewer", "media:write")).toBe(false);
  });

  it("IT manager can only assign editor and viewer roles", () => {
    expect(assignableRoles("it_manager")).toEqual(["content_editor", "viewer"]);
    expect(assignableRoles("content_editor")).toEqual([]);
    expect(assignableRoles("viewer")).toEqual([]);
  });

  it("IT manager cannot modify peers or super admins", () => {
    expect(canManageRole("it_manager", "it_manager")).toBe(false);
    expect(canManageRole("it_manager", "super_admin")).toBe(false);
    expect(canManageRole("it_manager", "content_editor")).toBe(true);
    expect(canManageRole("content_editor", "viewer")).toBe(false);
  });
});
