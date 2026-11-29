"use client";

import type { MediaComponents } from "@pulse/player-ui";
import { useEffect, useRef } from "react";
import { View } from "react-native";

/** Browser stand-ins for expo-image / expo-video used by the live preview. */
const WebImage: MediaComponents["Image"] = ({ uri, style, fit }) => (
  <View style={style}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img
      src={uri}
      alt=""
      style={{ width: "100%", height: "100%", objectFit: fit, display: "block" }}
    />
  </View>
);

const WebVideo: MediaComponents["Video"] = ({
  uri,
  posterUri,
  style,
  fit,
  playing,
  muted,
  onEnd,
}) => {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (playing) {
      v.currentTime = 0;
      void v.play().catch(() => undefined);
    } else v.pause();
  }, [playing]);
  return (
    <View style={[style, { backgroundColor: "#000" }]}>
      <video
        ref={ref}
        src={uri}
        poster={posterUri ?? undefined}
        muted={muted}
        playsInline
        onEnded={onEnd}
        style={{ width: "100%", height: "100%", objectFit: fit, display: "block" }}
      />
    </View>
  );
};

export const webMedia: MediaComponents = { Image: WebImage, Video: WebVideo };
