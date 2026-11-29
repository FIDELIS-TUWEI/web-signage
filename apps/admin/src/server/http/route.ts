import "server-only";
import { objectId, type Permission } from "@signage/shared";
import { randomUUID } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { type AuditActor, type AuditEntry, recordAudit } from "../audit/audit";
import { getAuthContext } from "../auth/current-user";
import type { AuthContext, AuthUser } from "../auth/types";
import { connectDb } from "../db/connect";
import { env } from "../env";
import { logger } from "../logger";
import {
  assertPermission,
  assertPropertyAccess,
  canAccessProperty,
  propertyFilter,
} from "../rbac/scope";
import { ApiError, errorResponse, isDuplicateKeyError, zodToApiError } from "./errors";
import { clientIp, parseParam } from "./request";

type Params = Record<string, string>;
interface NextRouteContext {
  params: Promise<Params>;
}

export interface BaseContext<P extends Params> {
  req: NextRequest;
  params: P;
  requestId: string;
  ip: string;
}

export interface AuthedContext<P extends Params> extends BaseContext<P> {
  auth: AuthContext;
  user: AuthUser;
  actor: AuditActor;
  /** Validated, in-scope property id from the URL when `propertyParam` is set. */
  propertyId: string;
  audit(entry: Omit<AuditEntry, "actor" | "requestId" | "ip">): Promise<void>;
  canAccessProperty(id: Parameters<typeof canAccessProperty>[1]): boolean;
  assertPropertyAccess(id: Parameters<typeof assertPropertyAccess>[1]): void;
  propertyFilter(field?: string): Record<string, unknown>;
}

export interface RouteOptions<P extends Params> {
  /** Permission required to call this endpoint at all. */
  permission?: Permission;
  /** URL param holding a property id; access to it is checked before the handler runs. */
  propertyParam?: keyof P & string;
}

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function toResponse(err: unknown, requestId: string): Response {
  if (err instanceof ApiError) return errorResponse(err);
  if (err instanceof ZodError) return errorResponse(zodToApiError(err));
  if (isDuplicateKeyError(err)) {
    return errorResponse(
      ApiError.conflict("That already exists", { fields: Object.keys(err.keyValue ?? {}) }),
    );
  }
  logger.error("unhandled api error", { err, requestId });
  return NextResponse.json(
    { error: { code: "internal_error", message: "Something went wrong", details: { requestId } } },
    { status: 500 },
  );
}

/**
 * CSRF defence in depth (cookies are SameSite=Lax and mutations require JSON):
 * reject browser requests whose Origin isn't the CMS itself.
 */
function assertSameOrigin(req: NextRequest) {
  if (!MUTATING.has(req.method)) return;
  const origin = req.headers.get("origin");
  if (!origin) return;
  const allowed = new Set([new URL(env().APP_URL).origin, req.nextUrl.origin]);
  if (!allowed.has(origin)) throw ApiError.forbidden("Cross-origin request blocked");
}

function base<P extends Params>(req: NextRequest, params: P): BaseContext<P> {
  return {
    req,
    params,
    requestId: req.headers.get("x-request-id") ?? randomUUID(),
    ip: clientIp(req),
  };
}

function withRequestId(res: Response, requestId: string): Response {
  res.headers.set("x-request-id", requestId);
  res.headers.set("cache-control", res.headers.get("cache-control") ?? "no-store");
  return res;
}

/** Authenticated, permission- and property-scoped route handler. */
export function route<P extends Params = Params>(
  opts: RouteOptions<P>,
  handler: (ctx: AuthedContext<P>) => Promise<Response>,
) {
  return async (req: NextRequest, rc: NextRouteContext): Promise<Response> => {
    const params = ((await rc?.params) ?? {}) as P;
    const b = base(req, params);
    try {
      assertSameOrigin(req);
      await connectDb();
      const auth = await getAuthContext();
      if (!auth) throw ApiError.unauthorized();
      const { user } = auth;
      if (opts.permission) assertPermission(user, opts.permission);

      let propertyId = "";
      if (opts.propertyParam) {
        propertyId = parseParam(params[opts.propertyParam], objectId);
        assertPropertyAccess(user, propertyId);
      }

      const actor: AuditActor = { type: "user", id: user.id, label: user.name };
      const ctx: AuthedContext<P> = {
        ...b,
        auth,
        user,
        actor,
        propertyId,
        audit: (entry) =>
          recordAudit({
            propertyId: propertyId || null,
            ...entry,
            actor,
            requestId: b.requestId,
            ip: b.ip,
          }),
        canAccessProperty: (id) => canAccessProperty(user, id),
        assertPropertyAccess: (id) => assertPropertyAccess(user, id),
        propertyFilter: (field) => propertyFilter(user, field),
      };
      return withRequestId(await handler(ctx), b.requestId);
    } catch (err) {
      return withRequestId(toResponse(err, b.requestId), b.requestId);
    }
  };
}

/** Unauthenticated route (login helpers, invite acceptance, health). */
export function publicRoute<P extends Params = Params>(
  handler: (ctx: BaseContext<P>) => Promise<Response>,
) {
  return async (req: NextRequest, rc: NextRouteContext): Promise<Response> => {
    const params = ((await rc?.params) ?? {}) as P;
    const b = base(req, params);
    try {
      assertSameOrigin(req);
      await connectDb();
      return withRequestId(await handler(b), b.requestId);
    } catch (err) {
      return withRequestId(toResponse(err, b.requestId), b.requestId);
    }
  };
}

export const json = <T>(data: T, init?: ResponseInit) => NextResponse.json(data, init);
export const noContent = () => new NextResponse(null, { status: 204 });
