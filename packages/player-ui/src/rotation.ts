import { type Manifest, type PlayableSlide, playableSlides } from "@pulse/shared";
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
 * Slide rotation with hot-swap: a new manifest is adopted only at the next
 * slide boundary, so updates never interrupt what is on screen.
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

  // Nothing on screen yet (first load / was idle): adopt a new manifest immediately.
  useEffect(() => {
    if (manifest && (!state.manifest || state.list.length === 0)) advance();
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
