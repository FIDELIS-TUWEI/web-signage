import * as Sentry from "@sentry/react-native";
import Constants from "expo-constants";
import { otaInfo } from "@/update/ota-info";

/**
 * Crash and error reporting (Sentry). Enabled only when the build has
 * EXPO_PUBLIC_SENTRY_DSN. Native crashes are captured by the native SDK; the
 * Kotlin crash restarter chains to it, so the screen still restarts.
 *
 * Screens show no personal data, but IP addresses are dropped anyway
 * (sendDefaultPii: false) and events are tagged only with screen/property ids.
 */
const DSN = process.env.EXPO_PUBLIC_SENTRY_DSN;
let started = false;

export function initMonitoring() {
  if (started || !DSN) return;
  started = true;
  const extra = Constants.expoConfig?.extra as { variant?: string } | undefined;
  const ota = otaInfo();
  Sentry.init({
    dsn: DSN,
    environment: ota.channel ?? extra?.variant ?? "development",
    sendDefaultPii: false,
    // Errors only: a 24/7 screen would otherwise burn the performance quota.
    tracesSampleRate: 0,
    attachScreenshot: false,
    enableAutoSessionTracking: true,
    // A signage loop re-renders constantly; breadcrumbs from console are noise.
    maxBreadcrumbs: 50,
    beforeSend(event) {
      if (event.user) event.user = event.user.id ? { id: event.user.id } : undefined;
      return event;
    },
  });
  Sentry.setTag("runtime_version", ota.runtimeVersion ?? "unknown");
  if (ota.otaUpdateId) Sentry.setTag("ota_update_id", ota.otaUpdateId);
}

/** Tag reports with the paired screen, so errors can be traced to a physical device. */
export function setScreenContext(screen: { id: string | null; name: string }, propertyId: string) {
  if (!started) return;
  Sentry.setTag("screen_id", screen.id ?? "unpaired");
  Sentry.setTag("property_id", propertyId);
  Sentry.setContext("screen", { name: screen.name });
}

export function reportError(err: unknown, context?: Record<string, unknown>) {
  if (!started) return;
  Sentry.captureException(err, context ? { extra: context } : undefined);
}

export { Sentry };
