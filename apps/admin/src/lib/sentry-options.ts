import type { ErrorEvent } from "@sentry/nextjs";

/**
 * Shared Sentry options for the browser, Node and Edge runtimes.
 *
 * Kenya DPA / data minimisation: no IP addresses, cookies, request bodies or
 * e-mail addresses leave the CMS. Errors carry the request id so they can be
 * matched to the structured logs.
 */
const SENSITIVE_HEADERS = ["authorization", "cookie", "set-cookie", "x-forwarded-for", "x-real-ip"];
const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/g;

export function scrubEvent(event: ErrorEvent): ErrorEvent {
  if (event.user) event.user = event.user.id ? { id: event.user.id } : undefined;
  if (event.request) {
    delete event.request.cookies;
    delete event.request.data;
    if (event.request.headers) {
      for (const h of Object.keys(event.request.headers)) {
        if (SENSITIVE_HEADERS.includes(h.toLowerCase())) delete event.request.headers[h];
      }
    }
    if (event.request.query_string) event.request.query_string = "[redacted]";
  }
  if (event.message) event.message = event.message.replace(EMAIL, "[email]");
  for (const ex of event.exception?.values ?? []) {
    if (ex.value) ex.value = ex.value.replace(EMAIL, "[email]");
  }
  return event;
}

export function sentryOptions(dsn: string | undefined) {
  return {
    dsn,
    enabled: Boolean(dsn),
    environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT ?? process.env.NODE_ENV,
    sendDefaultPii: false,
    tracesSampleRate: Number(process.env.NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE ?? 0.05),
    beforeSend: scrubEvent,
  };
}
