import "server-only";
import type { AuditActorType } from "@signage/shared";
import { Types } from "mongoose";
import { pseudonymize } from "../crypto";
import { AuditLog } from "../db/models";
import { env } from "../env";
import { logger } from "../logger";
import { diff, normalize } from "./diff";

export interface AuditActor {
  type: AuditActorType;
  id: string | null;
  label: string;
}

export const SYSTEM_ACTOR: AuditActor = { type: "system", id: null, label: "system" };

export interface AuditEntry {
  actor: AuditActor;
  /** dotted verb: "<entity>.<verb>", e.g. "user.invite", "auth.login" */
  action: string;
  entity: { type: string; id?: string | Types.ObjectId | null; label?: string | null };
  /** Single property shortcut; merged with `propertyIds`. */
  propertyId?: string | Types.ObjectId | null;
  propertyIds?: (string | Types.ObjectId)[];
  before?: unknown;
  after?: unknown;
  meta?: Record<string, unknown>;
  requestId?: string | null;
  ip?: string | null;
}

function toObjectId(v: string | Types.ObjectId | null | undefined): Types.ObjectId | null {
  if (!v) return null;
  if (v instanceof Types.ObjectId) return v;
  return Types.ObjectId.isValid(v) ? new Types.ObjectId(v) : null;
}

function uniqueIds(values: (string | Types.ObjectId | null | undefined)[]): Types.ObjectId[] {
  const seen = new Map<string, Types.ObjectId>();
  for (const v of values) {
    const id = toObjectId(v);
    if (id) seen.set(id.toHexString(), id);
  }
  return [...seen.values()];
}

/**
 * Append an audit entry. Never throws: a failed audit write is logged in full
 * to stdout (so it can be recovered from platform logs) rather than failing a
 * mutation that has already been committed.
 */
export async function recordAudit(entry: AuditEntry): Promise<void> {
  const changes =
    entry.before === undefined && entry.after === undefined
      ? null
      : diff(entry.before ?? null, entry.after ?? null);
  const at = new Date();
  const doc = {
    at,
    actor: {
      type: entry.actor.type,
      id: toObjectId(entry.actor.id),
      label: entry.actor.label.slice(0, 120),
    },
    propertyIds: uniqueIds([entry.propertyId, ...(entry.propertyIds ?? [])]),
    action: entry.action,
    entity: {
      type: entry.entity.type,
      id: toObjectId(entry.entity.id),
      label: entry.entity.label?.slice(0, 200) ?? null,
    },
    changes,
    meta: entry.meta ? (normalize(entry.meta) as Record<string, unknown>) : null,
    requestId: entry.requestId ?? null,
    ipHash: entry.ip && entry.ip !== "unknown" ? pseudonymize(entry.ip) : null,
    expireAt: new Date(at.getTime() + env().AUDIT_RETENTION_DAYS * 86_400_000),
  };
  try {
    await AuditLog.create(doc);
  } catch (err) {
    logger.error("audit write failed", { err, audit: normalize(doc) });
  }
}
