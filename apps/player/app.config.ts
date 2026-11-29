import type { ConfigContext, ExpoConfig } from "expo/config";

/**
 * Pulse Signage Player — one APK/AAB for Android TV and plain Android
 * (phones, tablets, signage boxes). All native changes live here as config
 * plugins so `expo prebuild --clean` always reproduces the android/ folder.
 *
 * Build variants (eas.json, Phase 6): development | sideload | production.
 */
const PRODUCT_NAME = "Pulse Signage Player";
const ANDROID_PACKAGE = "com.pulsedigitalsignage.player";

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: PRODUCT_NAME,
  slug: "pulse-signage-player",
  scheme: "pulsesignage",
  version: "0.1.0",
  // Orientation is locked at runtime per screen (CMS setting); "default" allows both.
  orientation: "default",
  icon: "./assets/icon.png",
  userInterfaceStyle: "dark",
  backgroundColor: "#0F172A",
  android: {
    package: ANDROID_PACKAGE,
    versionCode: 1,
    // The device token must never leave the device via Android backup.
    allowBackup: false,
    adaptiveIcon: { foregroundImage: "./assets/adaptive-icon.png", backgroundColor: "#0F172A" },
    // Least privilege: nothing beyond networking and keeping the screen on.
    permissions: [
      "android.permission.INTERNET",
      "android.permission.ACCESS_NETWORK_STATE",
      "android.permission.WAKE_LOCK",
    ],
    blockedPermissions: [
      "android.permission.RECORD_AUDIO",
      "android.permission.CAMERA",
      "android.permission.READ_EXTERNAL_STORAGE",
      "android.permission.WRITE_EXTERNAL_STORAGE",
      "android.permission.SYSTEM_ALERT_WINDOW",
      "android.permission.VIBRATE",
    ],
  },
  plugins: [
    ["@react-native-tvos/config-tv", { isTV: true, androidTVBanner: "./assets/tv-banner.png" }],
    "expo-router",
    [
      "expo-splash-screen",
      { image: "./assets/splash.png", imageWidth: 240, backgroundColor: "#0F172A" },
    ],
    "expo-secure-store",
    "expo-video",
    ["expo-screen-orientation", { initialOrientation: "DEFAULT" }],
    // HOME launcher + lock-task kiosk (see plugins/ and modules/pulse-kiosk).
    "./plugins/with-signage-launcher.js",
  ],
  extra: {
    // Baked at build time; see .env.example.
    apiUrl: process.env.EXPO_PUBLIC_API_URL ?? "http://10.0.2.2:3000",
  },
});
