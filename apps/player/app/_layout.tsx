import { type ErrorBoundaryProps, Stack } from "expo-router";
import * as NavigationBar from "expo-navigation-bar";
import { StatusBar } from "expo-status-bar";
import * as SystemUI from "expo-system-ui";
import { useKeepAwake } from "expo-keep-awake";
import { useEffect } from "react";
import { Platform, Text, View } from "react-native";
import { initMonitoring, reportError, Sentry } from "@/monitoring";

// Before the first render, so start-up crashes are reported too.
initMonitoring();

/**
 * Full-screen, always-on shell. Kiosk lock, the boot receiver and the native
 * crash restarter live in modules/pulse-kiosk.
 */
function RootLayout() {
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
export default Sentry.wrap(RootLayout);

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => {
    reportError(error, { boundary: "root" });
  }, [error]);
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
