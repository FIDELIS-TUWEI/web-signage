import type { DeviceCommandDTO } from "@pulse/shared";
import { PlayerUIProvider, useSlideRotation } from "@pulse/player-ui";
import { getTheme } from "@pulse/ui-tokens";
import * as ScreenOrientation from "expo-screen-orientation";
import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  Text,
  useTVEventHandler,
  useWindowDimensions,
  View,
} from "react-native";
import { serverNow } from "@/clock";
import { clearMediaCache } from "@/cache/media-cache";
import { clearContentState } from "@/cache/store";
import { createSequenceDetector, createTapCounter, MAINTENANCE_SEQUENCE } from "@/device/gestures";
import { IdentifyOverlay } from "@/device/identify-overlay";
import { useDeviceServices } from "@/device/use-device-services";
import { nativeMedia } from "@/media";
import { setScreenContext } from "@/monitoring";
import { Stage } from "@/stage";
import { clearDevice } from "@/storage";
import { useSync } from "@/use-sync";
import { clearWeather, useWeather } from "@/weather";

const LOCKS = {
  landscape: ScreenOrientation.OrientationLock.LANDSCAPE,
  portrait: ScreenOrientation.OrientationLock.PORTRAIT,
  auto: ScreenOrientation.OrientationLock.DEFAULT,
} as const;

export default function PlayScreen() {
  // Realtime commands → device services (wired through a ref to avoid a dependency cycle).
  const commandRef = useRef<((c: DeviceCommandDTO) => void) | null>(null);
  const { manifest, revoked, status, refresh } = useSync({
    onCommand: (c) => commandRef.current?.(c),
  });
  const error = status.error;
  const { width, height } = useWindowDimensions();
  const rotation = useSlideRotation(manifest, serverNow);
  const shown = rotation.manifest ?? manifest;

  const [identifyUntil, setIdentifyUntil] = useState(0);
  const identify = useCallback(
    (seconds: number) => setIdentifyUntil(Date.now() + seconds * 1000),
    [],
  );
  const { processCommand, onSlideBoundary } = useDeviceServices({
    manifest,
    status,
    refresh,
    identify,
  });
  useEffect(() => {
    if (manifest) setScreenContext(manifest.screen, manifest.property.id);
  }, [manifest]);
  // Updates restart the player, so they only ever apply between slides.
  useEffect(() => {
    if (rotation.epoch > 0) onSlideBoundary();
  }, [rotation.epoch, onSlideBoundary]);
  useEffect(() => {
    commandRef.current = (c) => void processCommand(c);
  }, [processCommand]);

  // Unpaired in the CMS → forget the token and show a new pairing code.
  useEffect(() => {
    if (!revoked) return;
    // A revoked screen must not keep showing the property's content.
    clearContentState();
    clearWeather();
    clearMediaCache();
    void clearDevice().then(() => router.replace("/pair"));
  }, [revoked]);

  // Lock orientation to the screen's CMS setting.
  const orientation = shown?.screen.orientation ?? "auto";
  useEffect(() => {
    void ScreenOrientation.lockAsync(LOCKS[orientation]);
  }, [orientation]);

  // Hidden maintenance menu: ↑↑↓↓←→←→ on the remote, or 5 taps top-left.
  const [detectKeys] = useState(() => createSequenceDetector(MAINTENANCE_SEQUENCE, 6000));
  const [countTap] = useState(() => createTapCounter(5, 3000));
  const openMaintenance = useCallback(() => router.push("/maintenance"), []);
  const onRemote = useCallback(
    (evt: { eventType?: string }) => {
      if (evt.eventType && detectKeys(evt.eventType)) openMaintenance();
    },
    [detectKeys, openMaintenance],
  );
  useTVEventHandler(onRemote);

  const weather = useWeather(Boolean(manifest?.property.weatherEnabled));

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
      weather,
      barWeather: shown.screen.settings.showWeather,
    };
  }, [shown, width, height, weather]);

  const cornerTap = (
    <Pressable
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      focusable={false}
      onPress={() => countTap() && openMaintenance()}
      style={{ position: "absolute", left: 0, top: 0, width: 140, height: 140 }}
    />
  );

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
        {cornerTap}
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
          count={rotation.count}
          onVideoEnd={rotation.advance}
        />
      </PlayerUIProvider>
      {identifyUntil > 0 && (
        <IdentifyOverlay
          until={identifyUntil}
          onDone={() => setIdentifyUntil(0)}
          screenName={shown.screen.name}
          zoneName={shown.screen.zoneName}
          propertyName={shown.property.name}
        />
      )}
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
      {cornerTap}
    </View>
  );
}
