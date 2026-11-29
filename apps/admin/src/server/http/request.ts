import "server-only";
import type { z } from "zod";
import { env } from "../env";
import { ApiError, zodToApiError } from "./errors";

const MAX_JSON_BYTES = 256 * 1024;

/** Parse and validate a JSON body. Rejects oversize and non-JSON payloads. */
export async function parseJson<S extends z.ZodType>(
  req: Request,
  schema: S,
): Promise<z.output<S>> {
  const type = req.headers.get("content-type") ?? "";
  if (!type.includes("application/json")) throw ApiError.badRequest("Expected application/json");
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_JSON_BYTES) throw new ApiError(413, "payload_too_large", "Request body too large");
  const text = await req.text();
  if (text.length > MAX_JSON_BYTES)
    throw new ApiError(413, "payload_too_large", "Request body too large");
  let raw: unknown;
  try {
    raw = text ? JSON.parse(text) : {};
  } catch {
    throw ApiError.badRequest("Malformed JSON");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw zodToApiError(parsed.error);
  return parsed.data;
}

/** Validate query-string params. Repeated keys are rejected (HPP protection). */
export function parseQuery<S extends z.ZodType>(req: Request, schema: S): z.output<S> {
  const params = new URL(req.url).searchParams;
  const obj: Record<string, string> = {};
  for (const key of new Set(params.keys())) {
    const all = params.getAll(key);
    if (all.length > 1) throw ApiError.badRequest(`Duplicate query parameter "${key}"`);
    obj[key] = all[0] ?? "";
  }
  const parsed = schema.safeParse(obj);
  if (!parsed.success) throw zodToApiError(parsed.error);
  return parsed.data;
}

export function parseParam<S extends z.ZodType>(value: unknown, schema: S): z.output<S> {
  const parsed = schema.safeParse(value);
  // Malformed ids are indistinguishable from missing resources.
  if (!parsed.success) throw ApiError.notFound();
  return parsed.data;
}

/**
 * Client IP, honouring only the configured number of trusted proxy hops
 * (Vercel / nginx on Lightsail append to X-Forwarded-For).
 */
export function clientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const parts = xff
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
    const hops = env().TRUSTED_PROXY_HOPS;
    const idx = Math.max(0, parts.length - hops);
    const ip = parts[idx] ?? parts[0];
    if (ip) return ip;
  }
  return req.headers.get("x-real-ip") ?? "unknown";
}

export function userAgent(req: Request): string | null {
  return req.headers.get("user-agent")?.slice(0, 200) ?? null;
}
