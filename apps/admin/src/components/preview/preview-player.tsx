"use client";

import { activePlaylist, type Manifest, type WeatherDTO } from "@pulse/shared";
import { FallbackSlide, PlayerUIProvider, SlideView, useSlideRotation } from "@pulse/player-ui";
import { getTheme } from "@pulse/ui-tokens";
import { Pause, Play, SkipForward } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { webMedia } from "./web-media";

/**
 * Plays a manifest exactly as a screen would — same templates, same
 * scheduling and rotation code — inside a scaled 16:9 / 9:16 frame.
 */
export default function PreviewPlayer({
  manifest,
  portrait,
  nowFn,
  weather,
}: {
  manifest: Manifest;
  portrait: boolean;
  nowFn: () => Date;
  weather: WeatherDTO | null;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 960, height: 540 });
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const ro = new ResizeObserver(
      ([e]) => e && setSize({ width: e.contentRect.width, height: e.contentRect.height }),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const rotation = useSlideRotation(manifest, nowFn, { paused });
  const shown = rotation.manifest ?? manifest;
  const ui = useMemo(() => {
    const logo = shown.property.logoMediaId ? shown.media[shown.property.logoMediaId] : undefined;
    return {
      theme: getTheme(shown.property.themeKey),
      timezone: shown.property.timezone,
      propertyName: shown.property.name,
      logoUri: logo?.url ?? null,
      now: nowFn,
      stage: size,
      media: webMedia,
      volume: 0,
      weather,
      barWeather: shown.screen.settings.showWeather,
    };
  }, [shown, size, nowFn, weather]);
  const playlist = activePlaylist(shown, nowFn());

  return (
    <div className="space-y-3">
      <div
        ref={frame}
        className="relative mx-auto w-full overflow-hidden rounded-lg border bg-black shadow-sm"
        style={{
          aspectRatio: portrait ? "9 / 16" : "16 / 9",
          maxWidth: portrait ? 420 : undefined,
        }}
      >
        <PlayerUIProvider value={ui}>
          <View
            style={{ position: "absolute", inset: 0, backgroundColor: ui.theme.colors.background }}
          >
            <div
              key={`${rotation.epoch}:${rotation.current?.slide.key ?? "fallback"}`}
              className="absolute inset-0 animate-[pulse-fade_600ms_ease-out]"
            >
              {rotation.current ? (
                <SlideView
                  manifest={shown}
                  slide={rotation.current.slide}
                  active={!paused}
                  onVideoEnd={rotation.advance}
                />
              ) : (
                <FallbackSlide />
              )}
            </div>
          </View>
        </PlayerUIProvider>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Button
          size="sm"
          variant="outline"
          onClick={() => setPaused((p) => !p)}
          aria-label={paused ? "Play" : "Pause"}
        >
          {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
        </Button>
        <Button size="sm" variant="outline" onClick={rotation.advance} aria-label="Next slide">
          <SkipForward className="h-4 w-4" />
        </Button>
        <span className="text-muted-foreground">
          {rotation.count
            ? `Slide ${rotation.index + 1} of ${rotation.count} · ${rotation.current?.durationSec}s`
            : "Nothing scheduled — screens show the welcome fallback"}
          {playlist
            ? ` · Playlist: ${playlist.name} (${playlist.level}, priority ${playlist.priority})`
            : ""}
        </span>
      </div>
    </div>
  );
}
