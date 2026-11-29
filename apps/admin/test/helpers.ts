import type { Role } from "@signage/shared";
import { NextRequest } from "next/server";
import { hashPassword } from "@/server/auth/password";
import { createSession } from "@/server/auth/sessions";
import { Property, User, Zone } from "@/server/db/models";
import { authState } from "./setup";

export const PASSWORD = "correct horse battery staple";
let passwordHash: string | undefined;

export async function makeProperty(slug: string, name = slug) {
  const p = await Property.create({ slug, name, themeKey: "neutral" });
  return { id: p._id.toHexString(), doc: p };
}

export async function makeZone(propertyId: string, slug = "lobby") {
  const z = await Zone.create({ propertyId, name: slug, slug, kind: "lobby" });
  return z._id.toHexString();
}

export async function makeUser(
  role: Role,
  propertyIds: string[] = [],
  overrides: Record<string, unknown> = {},
) {
  passwordHash ??= await hashPassword(PASSWORD);
  const n = Math.random().toString(36).slice(2, 8);
  const u = await User.create({
    email: `${role}-${n}@example.test`,
    name: `${role} ${n}`,
    role,
    propertyIds: role === "super_admin" ? [] : propertyIds,
    status: "active",
    passwordHash,
    ...overrides,
  });
  return { id: u._id.toHexString(), email: u.email, name: u.name, role };
}

/** Create a real server-side session and make the mocked Auth.js return it. */
export async function signInAs(user: { id: string }) {
  const { sessionId } = await createSession(user.id, { ip: "127.0.0.1" });
  authState.sid = sessionId;
  return sessionId;
}

export function signOut() {
  authState.sid = null;
}

type Handler = (
  req: NextRequest,
  ctx: { params: Promise<Record<string, string>> },
) => Promise<Response>;

export interface CallOptions {
  method?: string;
  body?: unknown;
  params?: Record<string, string>;
  headers?: Record<string, string>;
  query?: Record<string, string>;
}

/** Invoke a route handler exactly as Next.js would. */
export async function call(handler: Handler, path: string, opts: CallOptions = {}) {
  const url = new URL(path, "http://localhost:3000");
  for (const [k, v] of Object.entries(opts.query ?? {})) url.searchParams.set(k, v);
  const headers: Record<string, string> = { "x-forwarded-for": "10.0.0.1", ...opts.headers };
  if (opts.body !== undefined) headers["content-type"] = "application/json";
  const req = new NextRequest(url, {
    method: opts.method ?? "GET",
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  const res = await handler(req, { params: Promise.resolve(opts.params ?? {}) });
  const text = await res.text();
  let json: unknown;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    json = text;
  }
  return {
    status: res.status,
    json: json as Record<string, unknown> & { error?: { code: string } },
    text,
    headers: res.headers,
  };
}
