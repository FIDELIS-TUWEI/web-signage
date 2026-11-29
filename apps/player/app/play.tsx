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
import { useManifest } from "@/use-manifest";

const LOCKS = {
  landscape: ScreenOrientation.OrientationLock.LANDSCAPE,
  portrait: ScreenOrientation.OrientationLock.PORTRAIT,
  auto: ScreenOrientation.OrientationLock.DEFAULT,
} as const;

export default function PlayScreen() {
  const { manifest, revoked, error } = useManifest();
  const { width, height } = useWindowDimensions();
  const rotation = useSlideRotation(manifest, serverNow);
  const shown = rotation.manifest ?? manifest;

  // Unpaired in the CMS → forget the token and show a new pairing code.
  useEffect(() => {
    if (!revoked) return;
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
    </View>
  );
}
