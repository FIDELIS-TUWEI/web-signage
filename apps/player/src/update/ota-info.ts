import * as Updates from "expo-updates";

/** Which JS bundle is running (embedded vs. an OTA update) — reported in the heartbeat. */
export function otaInfo() {
  return {
    runtimeVersion: Updates.runtimeVersion ?? null,
    otaUpdateId: Updates.isEmbeddedLaunch ? null : (Updates.updateId ?? null),
    channel: Updates.channel ?? null,
  };
}
