import "server-only";
import type {
  AuditLogDTO,
  PropertyDTO,
  PropertySettings,
  Role,
  ThemeKey,
  UserDTO,
  UserStatus,
  VenueDTO,
  ZoneDTO,
  ZoneKind,
} from "@pulse/shared";
import type { Types } from "mongoose";

type Id = Types.ObjectId | string;
const hex = (v: Id | null | undefined): string | null =>
  v == null ? null : typeof v === "string" ? v : v.toHexString();
const iso = (d: Date | null | undefined): string | null => (d ? d.toISOString() : null);

export interface UserLike {
  _id: Id;
  email: string;
  name: string;
  role: string;
  propertyIds?: Id[] | null;
  status: string;
  totp?: { enabled?: boolean | null } | null;
  lastLoginAt?: Date | null;
  lockedUntil?: Date | null;
  createdAt?: Date | null;
}

export function toUserDTO(u: UserLike): UserDTO {
  const locked = u.lockedUntil && u.lockedUntil.getTime() > Date.now() ? u.lockedUntil : null;
  return {
    id: hex(u._id)!,
    email: u.email,
    name: u.name,
    role: u.role as Role,
    propertyIds: (u.propertyIds ?? []).map((p) => hex(p)!),
    status: u.status as UserStatus,
    totpEnabled: Boolean(u.totp?.enabled),
    lastLoginAt: iso(u.lastLoginAt),
    lockedUntil: iso(locked),
    createdAt: iso(u.createdAt) ?? new Date(0).toISOString(),
  };
}

export function toPropertyDTO(p: {
  _id: Id;
  slug: string;
  name: string;
  timezone: string;
  themeKey: string;
  logoMediaId?: Id | null;
  contentVersion?: number | null;
  settings?: { forexStaleHours?: number | null } | null;
  weatherLocation?: { lat: number; lon: number; label: string } | null;
}): PropertyDTO {
  const settings: PropertySettings = { forexStaleHours: p.settings?.forexStaleHours ?? 24 };
  const w = p.weatherLocation;
  return {
    id: hex(p._id)!,
    slug: p.slug,
    name: p.name,
    timezone: p.timezone,
    themeKey: p.themeKey as ThemeKey,
    logoMediaId: hex(p.logoMediaId),
    contentVersion: p.contentVersion ?? 0,
    settings,
    weatherLocation: w ? { lat: w.lat, lon: w.lon, label: w.label } : null,
  };
}

export function toZoneDTO(z: {
  _id: Id;
  propertyId: Id;
  name: string;
  slug: string;
  kind: string;
}): ZoneDTO {
  return {
    id: hex(z._id)!,
    propertyId: hex(z.propertyId)!,
    name: z.name,
    slug: z.slug,
    kind: z.kind as ZoneKind,
  };
}

export function toVenueDTO(v: {
  _id: Id;
  propertyId: Id;
  name: string;
  floor?: string | null;
}): VenueDTO {
  return { id: hex(v._id)!, propertyId: hex(v.propertyId)!, name: v.name, floor: v.floor ?? null };
}

export function toAuditDTO(a: {
  _id: Id;
  at: Date;
  actor: { type: string; id?: Id | null; label: string };
  propertyIds?: Id[] | null;
  action: string;
  entity: { type: string; id?: Id | null; label?: string | null };
  changes?: unknown;
  meta?: unknown;
}): AuditLogDTO {
  return {
    id: hex(a._id)!,
    at: a.at.toISOString(),
    actor: {
      type: a.actor.type as AuditLogDTO["actor"]["type"],
      id: hex(a.actor.id),
      label: a.actor.label,
    },
    propertyIds: (a.propertyIds ?? []).map((p) => hex(p)!),
    action: a.action,
    entity: { type: a.entity.type, id: hex(a.entity.id), label: a.entity.label ?? null },
    changes: (a.changes as AuditLogDTO["changes"]) ?? null,
    meta: (a.meta as AuditLogDTO["meta"]) ?? null,
  };
}
