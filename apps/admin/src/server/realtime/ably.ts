import "server-only";
import * as Ably from "ably";
import { env } from "../env";
import { logger } from "../logger";

/**
 * Server side of realtime. Vercel functions can't hold sockets, so the API
 * only *publishes* over Ably's REST API and signs short-lived token requests;
 * screens and browsers hold the realtime connections.
 *
 * Publishing is best effort by design: MongoDB is the source of truth and
 * screens self-heal (reconnect / network change / 60s fallback), so a missed
 * or failed publish only delays an update — it never loses one.
 */

let rest: Ably.Rest | null | undefined;

function client(): Ably.Rest | null {
  if (rest !== undefined) return rest;
  const key = env().ABLY_API_KEY;
  rest = key
    ? new Ably.Rest({ key, httpRequestTimeout: 3000, idempotentRestPublishing: true })
    : null;
  return rest;
}

export function realtimeConfigured(): boolean {
  return client() !== null;
}

export interface OutgoingMessage {
  channel: string;
  name: string;
  data: Record<string, unknown>;
}

/** Publish several messages in parallel; logs and swallows failures. */
export async function publish(messages: OutgoingMessage[]): Promise<void> {
  const c = client();
  if (!c || !messages.length) return;
  await Promise.all(
    messages.map(async (m) => {
      try {
        await c.channels.get(m.channel).publish(m.name, m.data);
      } catch (err) {
        logger.warn("realtime publish failed", { channel: m.channel, name: m.name, err });
      }
    }),
  );
}

/**
 * Signed token request (computed locally — no network call). The holder can
 * exchange it with Ably for a token limited to `capability` for `ttlMs`.
 */
export async function createTokenRequest(
  clientId: string,
  capability: Record<string, string[]>,
  ttlMs: number,
) {
  const c = client();
  if (!c) return null;
  return c.auth.createTokenRequest({
    clientId,
    capability: JSON.stringify(capability),
    ttl: ttlMs,
  });
}

/** Test helper. */
export function resetRealtimeClient() {
  rest = undefined;
}
