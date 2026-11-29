import { Types } from "mongoose";

/** Keys never written to the audit log, at any depth. */
const REDACTED_KEYS = new Set([
  "password",
  "passwordHash",
  "totp",
  "secret",
  "secretEnc",
  "pendingSecretEnc",
  "token",
  "tokenHash",
  "deviceTokenHash",
  "pendingTokenEnc",
  "pollSecretHash",
  "maintenancePinHash",
]);
const IGNORED_KEYS = new Set(["_id", "createdAt", "updatedAt", "__v"]);
const MAX_DEPTH = 4;
const MAX_VALUE_LENGTH = 2000;

export type Changes = Record<string, { before: unknown; after: unknown }>;

/** Convert Mongo/Date values into plain JSON-safe primitives, redacting secrets. */
export function normalize(value: unknown, redact = true): unknown {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (value instanceof Types.ObjectId) return value.toHexString();
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map((v) => normalize(v, redact));
  if (typeof value === "object") {
    const maybeDoc = value as { toObject?: () => unknown };
    if (typeof maybeDoc.toObject === "function") return normalize(maybeDoc.toObject(), redact);
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (redact && REDACTED_KEYS.has(k)) out[k] = "[redacted]";
      else out[k] = normalize(v, redact);
    }
    return out;
  }
  if (typeof value === "string" && value.length > MAX_VALUE_LENGTH) {
    return value.slice(0, MAX_VALUE_LENGTH) + "…";
  }
  return value;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function walk(before: unknown, after: unknown, path: string, depth: number, out: Changes) {
  if (isPlainObject(before) && isPlainObject(after) && depth < MAX_DEPTH) {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    for (const k of keys) {
      if (IGNORED_KEYS.has(k)) continue;
      const p = path ? `${path}.${k}` : k;
      if (REDACTED_KEYS.has(k)) {
        if (JSON.stringify(before[k]) !== JSON.stringify(after[k])) {
          out[p] = { before: "[redacted]", after: "[redacted]" };
        }
        continue;
      }
      walk(before[k], after[k], p, depth + 1, out);
    }
    return;
  }
  if (JSON.stringify(before) !== JSON.stringify(after)) {
    out[path || "value"] = { before: normalize(before ?? null), after: normalize(after ?? null) };
  }
}

/**
 * Flattened field-level diff. For creates pass `before = null`, for deletes
 * `after = null`. Returns null when nothing changed.
 */
export function diff(before: unknown, after: unknown): Changes | null {
  // Compare un-redacted values so secret changes are detected; output is redacted in walk().
  const b = normalize(before ?? {}, false);
  const a = normalize(after ?? {}, false);
  const out: Changes = {};
  walk(b, a, "", 0, out);
  return Object.keys(out).length ? out : null;
}
