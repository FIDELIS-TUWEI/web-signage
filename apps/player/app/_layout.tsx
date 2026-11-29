import { type ErrorBoundaryProps, Stack } from "expo-router";
import * as NavigationBar from "expo-navigation-bar";
import { StatusBar } from "expo-status-bar";
import * as SystemUI from "expo-system-ui";
import { useKeepAwake } from "expo-keep-awake";
import { useEffect } from "react";
import { Platform, Text, View } from "react-native";

/**
 * Full-screen, always-on shell. Kiosk lock, boot receiver and crash restart
 * are added in Phase 5 via config plugins.
 */
export default function RootLayout() {
  useKeepAwake();
  useEffect(() => {
    void SystemUI.setBackgroundColorAsync("#000000");
    if (Platform.OS === "android") {
      void NavigationBar.setVisibilityAsync("hidden");
    }
  }, []);
  return (
    <>
      <StatusBar hidden />
      <Stack
        screenOptions={{
          headerShown: false,
          animation: "fade",
          contentStyle: { backgroundColor: "#000" },
        }}
      />
    </>
  );
}

/** A render error never leaves a frozen screen: retry automatically after 10s. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => {
    const id = setTimeout(() => void retry(), 10_000);
    return () => clearTimeout(id);
  }, [retry]);
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: "#0F172A",
        alignItems: "center",
        justifyContent: "center",
        padding: 48,
      }}
    >
      <Text style={{ color: "#F8FAFC", fontSize: 32, fontWeight: "700" }}>Restarting…</Text>
      <Text style={{ color: "#94A3B8", fontSize: 18, marginTop: 12 }} numberOfLines={2}>
        {error.message}
      </Text>
    </View>
  );
}
