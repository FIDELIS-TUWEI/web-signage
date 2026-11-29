/**
 * Hidden maintenance-menu triggers (pure, unit-tested):
 *  - TV remote: ↑ ↑ ↓ ↓ ← → ← → within 6 seconds
 *  - Touch: 5 taps on the top-left corner within 3 seconds
 */
export const MAINTENANCE_SEQUENCE = [
  "up",
  "up",
  "down",
  "down",
  "left",
  "right",
  "left",
  "right",
] as const;

export function createSequenceDetector(
  sequence: readonly string[],
  windowMs: number,
  now = () => Date.now(),
) {
  let buffer: { key: string; at: number }[] = [];
  return (key: string): boolean => {
    const t = now();
    buffer = [...buffer, { key, at: t }]
      .filter((k) => t - k.at <= windowMs)
      .slice(-sequence.length);
    const match =
      buffer.length === sequence.length && buffer.every((k, i) => k.key === sequence[i]);
    if (match) buffer = [];
    return match;
  };
}

export function createTapCounter(taps: number, windowMs: number, now = () => Date.now()) {
  let times: number[] = [];
  return (): boolean => {
    const t = now();
    times = [...times, t].filter((x) => t - x <= windowMs);
    if (times.length >= taps) {
      times = [];
      return true;
    }
    return false;
  };
}
