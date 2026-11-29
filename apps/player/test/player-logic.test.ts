import { clockOffsetMs, observeServerTime, resetClock, serverNow } from "../src/clock";
import { backoffMs } from "../src/sync";

describe("server clock", () => {
  afterEach(resetClock);

  it("corrects a device clock that is behind, using the request midpoint", () => {
    const sentAt = Date.now();
    const receivedAt = sentAt + 200;
    // Server is 5 minutes ahead of this device.
    const serverIso = new Date(sentAt + 100 + 5 * 60_000).toISOString();
    observeServerTime(serverIso, sentAt, receivedAt);
    expect(Math.round(clockOffsetMs() / 1000)).toBe(300);
    expect(serverNow().getTime() - Date.now()).toBeGreaterThan(299_000);
  });

  it("ignores missing or garbage headers", () => {
    observeServerTime(null, 0, 1);
    observeServerTime("not a date", 0, 1);
    expect(clockOffsetMs()).toBe(0);
  });
});

describe("backoff", () => {
  it("grows exponentially with jitter and caps at 60s", () => {
    expect(backoffMs(0, 2000, 60_000, () => 0)).toBe(1000);
    expect(backoffMs(0, 2000, 60_000, () => 1)).toBe(2000);
    expect(backoffMs(3, 2000, 60_000, () => 1)).toBe(16_000);
    expect(backoffMs(20, 2000, 60_000, () => 1)).toBe(60_000);
  });
});
