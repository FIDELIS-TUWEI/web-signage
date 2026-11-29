import { PlayerUIProvider, useSlideRotation } from "@pulse/player-ui";
import { getTheme } from "@pulse/ui-tokens";
import * as ScreenOrientation from "expo-screen-orientation";
import { router } from "expo-router";
import { useEffect, useMemo } from "react";
import { ActivityIndicator, Text, useWindowDimensions, View } from "react-native";
import { serverNow } from "@/clock";
import { nativeMedia } from "@/media";
import { Stage } from "@/stage";
import { clearDevice } from "@/storage";
import { clearMediaCache } from "@/cache/media-cache";
import { clearContentState } from "@/cache/store";
import { useSync } from "@/use-sync";

const LOCKS = {
  landscape: ScreenOrientation.OrientationLock.LANDSCAPE,
  portrait: ScreenOrientation.OrientationLock.PORTRAIT,
  auto: ScreenOrientation.OrientationLock.DEFAULT,
} as const;

export default function PlayScreen() {
  const { manifest, revoked, status } = useSync();
  const error = status.error;
  const { width, height } = useWindowDimensions();
  const rotation = useSlideRotation(manifest, serverNow);
  const shown = rotation.manifest ?? manifest;

  // Unpaired in the CMS → forget the token and show a new pairing code.
  useEffect(() => {
    if (!revoked) return;
    // A revoked screen must not keep showing the property's content.
    clearContentState();
    clearMediaCache();
    void clearDevice().then(() => router.replace("/pair"));
  }, [revoked]);

  // Lock orientation to the screen's CMS setting.
  const orientation = shown?.screen.orientation ?? "auto";
  useEffect(() => {
    void ScreenOrientation.lockAsync(LOCKS[orientation]);
  }, [orientation]);

  const ui = useMemo(() => {
    if (!shown) return null;
    const logo = shown.property.logoMediaId ? shown.media[shown.property.logoMediaId] : undefined;
    return {
      theme: getTheme(shown.property.themeKey),
      timezone: shown.property.timezone,
      propertyName: shown.property.name,
      logoUri: logo?.url ?? null,
      now: serverNow,
      stage: { width, height },
      media: nativeMedia,
      volume: shown.screen.settings.volume,
    };
  }, [shown, width, height]);

  if (!shown || !ui) {
    return (
      <View
        style={{ flex: 1, backgroundColor: "#000", alignItems: "center", justifyContent: "center" }}
      >
        <ActivityIndicator color="#818CF8" size="large" />
        {error ? (
          <Text style={{ color: "#94A3B8", marginTop: 16, fontSize: 18 }}>
            Waiting for network…
          </Text>
        ) : null}
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: ui.theme.colors.background }}>
      <PlayerUIProvider value={ui}>
        <Stage
          manifest={shown}
          current={rotation.current}
          next={rotation.next}
          epoch={rotation.epoch}
          onVideoEnd={rotation.advance}
        />
      </PlayerUIProvider>
      {!status.online && (
        // Small, unobtrusive hint for staff: content is playing from the on-device cache.
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            right: 16,
            bottom: 16,
            backgroundColor: "rgba(0,0,0,0.55)",
            borderRadius: 999,
            paddingHorizontal: 12,
            paddingVertical: 4,
          }}
        >
          <Text style={{ color: "#F8FAFC", fontSize: 14 }}>Offline · playing saved content</Text>
        </View>
      )}
    </View>
  );
}
