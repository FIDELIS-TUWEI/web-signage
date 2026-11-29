import "server-only";
import * as Sentry from "@sentry/nextjs";

type Level = "debug" | "info" | "warn" | "error";
const ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

function threshold(): number {
  const lvl = (process.env.LOG_LEVEL as Level | undefined) ?? "info";
  return ORDER[lvl] ?? ORDER.info;
}

function serializeError(err: unknown) {
  if (err instanceof Error) return { name: err.name, message: err.message, stack: err.stack };
  return err;
}

function write(level: Level, msg: string, fields?: Record<string, unknown>) {
  // Unexpected errors also go to Sentry (a no-op when no DSN is configured).
  if (level === "error" && fields?.err !== undefined) {
    const requestId = typeof fields.requestId === "string" ? fields.requestId : undefined;
    Sentry.captureException(fields.err, {
      tags: requestId ? { requestId } : undefined,
      extra: { msg },
    });
  }
  if (ORDER[level] < threshold() || process.env.NODE_ENV === "test") return;
  const entry: Record<string, unknown> = { level, time: new Date().toISOString(), msg };
  if (fields) {
    for (const [k, v] of Object.entries(fields)) entry[k] = k === "err" ? serializeError(v) : v;
  }
  const line = JSON.stringify(entry);
  if (level === "error" || level === "warn") console.error(line);
  else process.stdout.write(line + "\n");
}

/** Structured JSON logger (one line per event) — readable by Vercel, CloudWatch and Lightsail logs. */
export const logger = {
  debug: (msg: string, f?: Record<string, unknown>) => write("debug", msg, f),
  info: (msg: string, f?: Record<string, unknown>) => write("info", msg, f),
  warn: (msg: string, f?: Record<string, unknown>) => write("warn", msg, f),
  error: (msg: string, f?: Record<string, unknown>) => write("error", msg, f),
  child(bound: Record<string, unknown>) {
    return {
      debug: (msg: string, f?: Record<string, unknown>) => write("debug", msg, { ...bound, ...f }),
      info: (msg: string, f?: Record<string, unknown>) => write("info", msg, { ...bound, ...f }),
      warn: (msg: string, f?: Record<string, unknown>) => write("warn", msg, { ...bound, ...f }),
      error: (msg: string, f?: Record<string, unknown>) => write("error", msg, { ...bound, ...f }),
    };
  },
};
