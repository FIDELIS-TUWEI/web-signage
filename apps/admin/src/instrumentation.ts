import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "@/lib/sentry-options";

/** Server-side error monitoring (Node and Edge runtimes). No-op without SENTRY_DSN. */
export function register() {
  Sentry.init(sentryOptions(process.env.SENTRY_DSN ?? process.env.NEXT_PUBLIC_SENTRY_DSN));
}

/** Reports errors thrown while rendering server components, route handlers and the proxy. */
export const onRequestError = Sentry.captureRequestError;
