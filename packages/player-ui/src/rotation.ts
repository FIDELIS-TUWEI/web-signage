import { type Manifest, type PlayableSlide, playableSlides, slideFingerprint } from "@pulse/shared";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

/** Re-check schedules this often while nothing is playable. */
export const IDLE_RECHECK_MS = 30_000;
/** Extra time a "play to end" video gets before we move on anyway (stuck decoder safety). */
export const VIDEO_GRACE_MS = 3_000;

/**
 * Where to continue after the playable list changes (new manifest or a
 * schedule window opening/closing): the slide after the current one if it
 * still exists, otherwise the same position.
 */
export function nextSlideIndex(
  prev: PlayableSlide[],
  prevIndex: number,
  next: PlayableSlide[],
): number {
  if (!next.length) return 0;
  const currentKey = prev[prevIndex]?.slide.key;
  const pos = currentKey ? next.findIndex((p) => p.slide.key === currentKey) : -1;
  if (pos >= 0) return (pos + 1) % next.length;
  return Math.min(prevIndex, next.length - 1) % next.length;
}

interface RotationState {
  manifest: Manifest | null;
  list: PlayableSlide[];
  index: number;
  /** Increments on every advance — keys timers and transitions. */
  epoch: number;
}

/**
 * Whether a newly arrived manifest changes what is on screen *right now*:
 * the current slide disappeared or its content differs. Only then do we swap
 * immediately; everything else waits for the next slide boundary.
 */
export function currentSlideChanged(
  prev: Manifest | null,
  next: Manifest,
  current: PlayableSlide | null,
  now: Date,
): boolean {
  if (!prev || !current) return true;
  const still = playableSlides(next, now).find((p) => p.slide.key === current.slide.key);
  if (!still) return true;
  return slideFingerprint(prev, current.slide) !== slideFingerprint(next, still.slide);
}

/**
 * Slide rotation with hot-swap: a new manifest is adopted at the next slide
 * boundary (no flicker) — unless the slide currently showing changed, in
 * which case its new version cross-fades in immediately.
 */
export function useSlideRotation(
  manifest: Manifest | null,
  now: () => Date,
  opts: { paused?: boolean } = {},
) {
  const pending = useRef(manifest);
  // Layout effects run before the effects below, so `advance` always sees the latest manifest.
  useLayoutEffect(() => {
    pending.current = manifest;
  }, [manifest]);

  const [state, setState] = useState<RotationState>(() => ({
    manifest,
    list: manifest ? playableSlides(manifest, now()) : [],
    index: 0,
    epoch: 0,
  }));

  const advance = useCallback(() => {
    setState((s) => {
      const m = pending.current;
      const list = m ? playableSlides(m, now()) : [];
      const index = s.list.length ? nextSlideIndex(s.list, s.index, list) : 0;
      return { manifest: m, list, index, epoch: s.epoch + 1 };
    });
  }, [now]);

  /** Adopt the pending manifest now, re-showing the current slide (in its new version) if it still plays. */
  const refreshCurrent = useCallback(() => {
    setState((s) => {
      const m = pending.current;
      const list = m ? playableSlides(m, now()) : [];
      const key = s.list[s.index]?.slide.key;
      const same = key ? list.findIndex((p) => p.slide.key === key) : -1;
      const index = same >= 0 ? same : s.list.length ? nextSlideIndex(s.list, s.index, list) : 0;
      return { manifest: m, list, index, epoch: s.epoch + 1 };
    });
  }, [now]);

  useEffect(() => {
    if (!manifest || manifest === state.manifest) return;
    const current = state.list[state.index] ?? null;
    if (state.list.length === 0 || currentSlideChanged(state.manifest, manifest, current, now()))
      refreshCurrent();
    // Otherwise the new manifest is picked up by the next scheduled advance().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [manifest]);

  const current = state.list[state.index] ?? null;
  const next =
    state.list.length > 1 ? (state.list[(state.index + 1) % state.list.length] ?? null) : null;

  useEffect(() => {
    if (opts.paused) return;
    const media =
      current?.slide.template === "media"
        ? state.manifest?.media[current.slide.mediaId]
        : undefined;
    const isFullVideo =
      media?.kind === "video" &&
      current?.slide.template === "media" &&
      current.slide.options.playFull;
    const ms = current
      ? current.durationSec * 1000 + (isFullVideo ? VIDEO_GRACE_MS : 0)
      : IDLE_RECHECK_MS;
    const id = setTimeout(advance, ms);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.epoch, opts.paused]);

  return {
    manifest: state.manifest,
    current,
    next,
    index: state.index,
    count: state.list.length,
    epoch: state.epoch,
    advance,
  };
}
