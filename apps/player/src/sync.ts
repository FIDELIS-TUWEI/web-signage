/** Exponential backoff with jitter for retries after network errors (max 60s). */
export function backoffMs(
  attempt: number,
  baseMs = 2_000,
  maxMs = 60_000,
  random = Math.random,
): number {
  const exp = Math.min(maxMs, baseMs * 2 ** Math.max(0, attempt));
  return Math.round(exp / 2 + random() * (exp / 2));
}
