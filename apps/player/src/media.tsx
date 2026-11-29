import type { MediaComponents } from "@pulse/player-ui";
import { Image as ExpoImage } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";

/** expo-image with a disk cache: every image a playlist uses is kept across restarts. */
const NativeImage: MediaComponents["Image"] = ({ uri, style, fit }) => (
  <ExpoImage
    source={{ uri }}
    style={style}
    contentFit={fit}
    cachePolicy="memory-disk"
    transition={0}
    recyclingKey={uri}
  />
);

/**
 * Hardware-decoded video. Plays only while its slide is visible; the poster
 * covers the first frames so there's never a black flash.
 */
const NativeVideo: MediaComponents["Video"] = ({
  uri,
  posterUri,
  style,
  fit,
  playing,
  muted,
  onEnd,
}) => {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = false;
    p.muted = muted;
  });

  // expo-video's player is a mutable native handle by design.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/immutability
    player.muted = muted;
  }, [player, muted]);

  useEffect(() => {
    if (playing) {
      // eslint-disable-next-line react-hooks/immutability
      player.currentTime = 0;
      player.play();
    } else {
      player.pause();
    }
  }, [player, playing]);

  useEffect(() => {
    if (!onEnd) return;
    const sub = player.addListener("playToEnd", onEnd);
    return () => sub.remove();
  }, [player, onEnd]);

  return (
    <View style={[style, styles.black]}>
      {posterUri ? (
        <ExpoImage
          source={{ uri: posterUri }}
          style={StyleSheet.absoluteFill}
          contentFit={fit}
          cachePolicy="memory-disk"
        />
      ) : null}
      <VideoView
        player={player}
        style={StyleSheet.absoluteFill}
        contentFit={fit}
        nativeControls={false}
      />
    </View>
  );
};

export const nativeMedia: MediaComponents = { Image: NativeImage, Video: NativeVideo };

/** Warm the image cache for the next slide so it appears instantly. */
export function prefetchImages(urls: (string | null | undefined)[]): void {
  const list = urls.filter((u): u is string => Boolean(u));
  if (list.length) void ExpoImage.prefetch(list, "memory-disk");
}

const styles = StyleSheet.create({ black: { backgroundColor: "#000", overflow: "hidden" } });
