import type { ApiErrorBody } from "@signage/shared";
import { NextResponse } from "next/server";
import { type ZodError } from "zod";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
    public readonly headers?: Record<string, string>,
  ) {
    super(message);
    this.name = "ApiError";
  }

  static badRequest(message = "Invalid request", details?: unknown) {
    return new ApiError(400, "bad_request", message, details);
  }
  static unauthorized(message = "Please sign in") {
    return new ApiError(401, "unauthorized", message);
  }
  static forbidden(message = "You don't have permission to do that") {
    return new ApiError(403, "forbidden", message);
  }
  /** Also used for out-of-scope resources so their existence isn't revealed. */
  static notFound(message = "Not found") {
    return new ApiError(404, "not_found", message);
  }
  static conflict(message: string, details?: unknown) {
    return new ApiError(409, "conflict", message, details);
  }
  static tooManyRequests(retryAfterSec: number) {
    return new ApiError(429, "rate_limited", "Too many attempts. Try again later.", undefined, {
      "Retry-After": String(retryAfterSec),
    });
  }
}

export function errorResponse(err: ApiError): NextResponse<ApiErrorBody> {
  const body: ApiErrorBody = { error: { code: err.code, message: err.message } };
  if (err.details !== undefined) body.error.details = err.details;
  return NextResponse.json(body, { status: err.status, headers: err.headers });
}

export function zodToApiError(err: ZodError): ApiError {
  return ApiError.badRequest(
    "Validation failed",
    err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
  );
}

/** Mongo duplicate-key → 409 with the offending field names. */
export function isDuplicateKeyError(
  err: unknown,
): err is { code: 11000; keyValue?: Record<string, unknown> } {
  return typeof err === "object" && err !== null && (err as { code?: number }).code === 11000;
}
