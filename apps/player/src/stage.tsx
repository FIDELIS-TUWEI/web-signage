import type { Manifest, PlayableSlide } from "@pulse/shared";
import { FallbackSlide, SlideView } from "@pulse/player-ui";
import { useEffect } from "react";
import { StyleSheet } from "react-native";
import Animated, { FadeIn, FadeOut, SlideInRight, SlideOutLeft } from "react-native-reanimated";
import { prefetchImages } from "./media";

const DURATION = 700;

function slideImages(m: Manifest, p: PlayableSlide | null): (string | null)[] {
  if (!p) return [];
  const s = p.slide;
  const url = (id: string | null | undefined): string | null => {
    const media = id ? m.media[id] : undefined;
    if (!media) return null;
    return media.kind === "image" ? media.url : media.posterUrl;
  };
  switch (s.template) {
    case "media":
      return [url(s.mediaId)];
    case "promo":
      return [url(m.promotions[s.promotionId]?.mediaId)];
    case "welcome":
      return [url(s.options.backgroundMediaId)];
    default:
      return [];
  }
}

/**
 * Shows the current slide with a GPU-driven transition (Reanimated layout
 * animations run on the UI thread, so they stay smooth on low-end TV SoCs).
 * The outgoing slide stays mounted until its exit animation finishes.
 */
export function Stage({
  manifest,
  current,
  next,
  epoch,
  count,
  onVideoEnd,
}: {
  manifest: Manifest;
  current: PlayableSlide | null;
  next: PlayableSlide | null;
  epoch: number;
  /** Playable slides right now. */
  count: number;
  onVideoEnd: () => void;
}) {
  useEffect(() => {
    prefetchImages(slideImages(manifest, next));
  }, [manifest, next]);

  if (!current) {
    return (
      <Animated.View
        key="fallback"
        style={StyleSheet.absoluteFill}
        entering={FadeIn.duration(DURATION)}
        exiting={FadeOut.duration(DURATION)}
      >
        <FallbackSlide />
      </Animated.View>
    );
  }

  const isVideo =
    current.slide.template === "media" && manifest.media[current.slide.mediaId]?.kind === "video";
  const t = current.slide.transition;
  const entering =
    t === "slide"
      ? SlideInRight.duration(DURATION)
      : t === "fade"
        ? FadeIn.duration(DURATION)
        : undefined;
  const exiting =
    t === "slide"
      ? SlideOutLeft.duration(DURATION)
      : t === "fade"
        ? FadeOut.duration(DURATION)
        : undefined;

  return (
    <Animated.View
      // A lone slide stays mounted (it still re-renders with new content) instead of
      // cross-fading into itself every rotation; videos remount so they start over.
      key={count === 1 && !isVideo ? current.slide.key : `${epoch}:${current.slide.key}`}
      style={StyleSheet.absoluteFill}
      entering={entering}
      exiting={exiting}
    >
      <SlideView manifest={manifest} slide={current.slide} active onVideoEnd={onVideoEnd} />
    </Animated.View>
  );
}
