/**
 * Server-corrected clock. Schedules run on the device, so a TV whose clock is
 * wrong (common on boxes without NTP) must still switch content on time.
 */
let offsetMs = 0;

/** Record server time from a response, assuming symmetric latency. */
export function observeServerTime(
  serverIso: string | null | undefined,
  sentAt: number,
  receivedAt: number,
): void {
  if (!serverIso) return;
  const server = Date.parse(serverIso);
  if (Number.isNaN(server)) return;
  const midpoint = sentAt + (receivedAt - sentAt) / 2;
  offsetMs = server - midpoint;
}

export function serverNow(): Date {
  return new Date(Date.now() + offsetMs);
}

export function clockOffsetMs(): number {
  return offsetMs;
}

/** Test helper. */
export function resetClock(): void {
  offsetMs = 0;
}
