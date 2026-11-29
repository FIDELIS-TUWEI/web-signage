import type { ConfigContext, ExpoConfig } from "expo/config";

/**
 * Pulse Signage Player — one APK/AAB for Android TV and plain Android
 * (phones, tablets, signage boxes). All native changes live here as config
 * plugins so `expo prebuild --clean` always reproduces the android/ folder.
 *
 * Variants (APP_VARIANT, set per profile in eas.json):
 *  - development: dev client, separate package id so it installs side by side
 *  - sideload:    signed APK for Chrome install; self-update ENABLED
 *                 (declares REQUEST_INSTALL_PACKAGES)
 *  - production:  signed AAB for Google Play; self-update DISABLED and
 *                 REQUEST_INSTALL_PACKAGES stripped (Play policy)
 */
type Variant = "development" | "sideload" | "production";

const PRODUCT_NAME = "Pulse Signage Player";
const ANDROID_PACKAGE = "com.pulsedigitalsignage.player";
/** Bump for every native release; OTA updates only reach builds with the same runtime fingerprint. */
const VERSION = "1.0.0";
/** EAS project (expo.dev/accounts/ftuwei/projects/pulse-signage-player). Not secret; env vars override. */
const EAS_PROJECT_ID = "06f9139b-42a7-458f-be8a-bf2779c0eb6f";
const EAS_OWNER = "ftuwei";

export function buildConfig(
  config: Partial<ExpoConfig>,
  env: NodeJS.ProcessEnv = process.env,
): ExpoConfig {
  const variant = (env.APP_VARIANT ?? "sideload") as Variant;
  if (!["development", "sideload", "production"].includes(variant)) {
    throw new Error(`Unknown APP_VARIANT "${variant}"`);
  }
  // An explicitly empty EAS_PROJECT_ID disables the default (tests, forks).
  const projectId = env.EAS_PROJECT_ID ?? EAS_PROJECT_ID;
  // EAS build servers evaluate this file again with only EAS environment variables. Without the
  // project id the binary would ship with no OTA update URL, and never receive updates.
  if (env.EAS_BUILD === "true" && variant !== "development" && !projectId) {
    throw new Error(
      "EAS_PROJECT_ID is not set on EAS. Run: eas env:create --name EAS_PROJECT_ID --value <id> " +
        "--environment production --environment preview --visibility plaintext",
    );
  }
  const selfUpdate = variant === "sideload";

  return {
    ...config,
    name: variant === "development" ? `${PRODUCT_NAME} (dev)` : PRODUCT_NAME,
    slug: "pulse-signage-player",
    scheme: "pulsesignage",
    version: VERSION,
    owner: env.EAS_OWNER ?? EAS_OWNER,
    // Orientation is locked at runtime per screen (CMS setting); "default" allows both.
    orientation: "default",
    icon: "./assets/icon.png",
    userInterfaceStyle: "dark",
    backgroundColor: "#0F172A",
    // OTA updates only reach binaries with the same native fingerprint.
    runtimeVersion: { policy: "fingerprint" },
    updates: projectId
      ? {
          url: `https://u.expo.dev/${projectId}`,
          enabled: variant !== "development",
          // Never block startup on the network; the player checks and applies updates itself at a safe moment.
          checkAutomatically: "NEVER",
          fallbackToCacheTimeout: 0,
        }
      : { enabled: false },
    android: {
      package: variant === "development" ? `${ANDROID_PACKAGE}.dev` : ANDROID_PACKAGE,
      // The device token must never leave the device via Android backup.
      allowBackup: false,
      adaptiveIcon: { foregroundImage: "./assets/adaptive-icon.png", backgroundColor: "#0F172A" },
      // Least privilege: networking, keeping the screen on — and installing our own updates (sideload only).
      permissions: [
        "android.permission.INTERNET",
        "android.permission.ACCESS_NETWORK_STATE",
        "android.permission.WAKE_LOCK",
        ...(selfUpdate ? ["android.permission.REQUEST_INSTALL_PACKAGES"] : []),
      ],
      blockedPermissions: [
        "android.permission.RECORD_AUDIO",
        "android.permission.CAMERA",
        "android.permission.READ_EXTERNAL_STORAGE",
        "android.permission.WRITE_EXTERNAL_STORAGE",
        "android.permission.SYSTEM_ALERT_WINDOW",
        "android.permission.VIBRATE",
        ...(selfUpdate ? [] : ["android.permission.REQUEST_INSTALL_PACKAGES"]),
      ],
    },
    plugins: [
      ["@react-native-tvos/config-tv", { isTV: true, androidTVBanner: "./assets/tv-banner.png" }],
      // 32- and 64-bit ARM only (signage SoCs); no x86 bloat in the APK.
      ["expo-build-properties", { android: { buildArchs: ["armeabi-v7a", "arm64-v8a"] } }],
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
      // Source-map / debug-symbol upload on EAS (needs SENTRY_AUTH_TOKEN as an EAS secret).
      ...(env.SENTRY_ORG && env.SENTRY_PROJECT
        ? [
            [
              "@sentry/react-native/expo",
              { organization: env.SENTRY_ORG, project: env.SENTRY_PROJECT },
            ] as [string, Record<string, string>],
          ]
        : []),
    ],
    extra: {
      // Baked at build time (EAS environment variable); see .env.example.
      apiUrl: env.EXPO_PUBLIC_API_URL ?? "http://10.0.2.2:3000",
      variant,
      selfUpdate,
      ...(projectId ? { eas: { projectId } } : {}),
    },
  };
}

export default ({ config }: ConfigContext): ExpoConfig => buildConfig(config);
