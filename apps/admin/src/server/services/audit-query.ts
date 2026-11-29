import "server-only";
import {
  type AuditQuery,
  hasGlobalPropertyAccess,
  type Paginated,
  type AuditLogDTO,
} from "@signage/shared";
import { Types } from "mongoose";
import type { AuthUser } from "../auth/types";
import { AuditLog } from "../db/models";
import { toAuditDTO } from "../dto";

const oid = (id: string) => new Types.ObjectId(id);
export const EXPORT_MAX_ROWS = 50_000;

/**
 * Build a scoped audit filter. Non-super-admins only ever see entries tied to
 * their properties; global entries (e.g. unknown-email login failures,
 * property creation) are super-admin only.
 */
export function auditFilter(
  actor: AuthUser,
  q: Omit<AuditQuery, "page" | "limit">,
): Record<string, unknown> | null {
  const f: Record<string, unknown> = {};
  if (q.propertyId) {
    if (!hasGlobalPropertyAccess(actor.role) && !actor.propertyIds.includes(q.propertyId))
      return null;
    f.propertyIds = oid(q.propertyId);
  } else if (!hasGlobalPropertyAccess(actor.role)) {
    f.propertyIds = { $in: actor.propertyIds.map(oid) };
  }
  if (q.actorId) f["actor.id"] = oid(q.actorId);
  if (q.action)
    f.action = q.action.endsWith(".") ? { $regex: `^${q.action.replace(/\./g, "\\.")}` } : q.action;
  if (q.entityType) f["entity.type"] = q.entityType;
  if (q.entityId) f["entity.id"] = oid(q.entityId);
  if (q.from || q.to) {
    const at: Record<string, Date> = {};
    if (q.from) at.$gte = new Date(q.from);
    if (q.to) at.$lte = new Date(q.to);
    f.at = at;
  }
  return f;
}

export async function searchAudit(actor: AuthUser, q: AuditQuery): Promise<Paginated<AuditLogDTO>> {
  const { page, limit, ...rest } = q;
  const filter = auditFilter(actor, rest);
  if (!filter) return { items: [], page, limit, total: 0 };
  const [docs, total] = await Promise.all([
    AuditLog.find(filter)
      .sort({ at: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    AuditLog.countDocuments(filter),
  ]);
  return { items: docs.map(toAuditDTO), page, limit, total };
}

/** Neutralise CSV/formula injection when opened in Excel. */
function csvCell(value: unknown): string {
  let s = value == null ? "" : typeof value === "string" ? value : JSON.stringify(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export const AUDIT_CSV_HEADER = [
  "time",
  "actor_type",
  "actor",
  "action",
  "entity_type",
  "entity",
  "entity_id",
  "property_ids",
  "changes",
  "meta",
];

export async function* exportAuditCsv(
  actor: AuthUser,
  q: Omit<AuditQuery, "page" | "limit">,
): AsyncGenerator<string> {
  yield AUDIT_CSV_HEADER.join(",") + "\n";
  const filter = auditFilter(actor, q);
  if (!filter) return;
  const cursor = AuditLog.find(filter).sort({ at: -1 }).limit(EXPORT_MAX_ROWS).lean().cursor();
  for await (const doc of cursor) {
    const a = toAuditDTO(doc);
    yield (
      [
        a.at,
        a.actor.type,
        a.actor.label,
        a.action,
        a.entity.type,
        a.entity.label,
        a.entity.id,
        a.propertyIds.join(" "),
        a.changes,
        a.meta,
      ]
        .map(csvCell)
        .join(",") + "\n"
    );
  }
}
