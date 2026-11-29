/**
 * Config plugin: make the player the device's HOME app so it is the first and
 * only thing shown after power-on, and allow lock-task (kiosk) mode.
 *
 *  - adds HOME + DEFAULT categories to the main launch intent-filter
 *    (LEANBACK_LAUNCHER is added by @react-native-tvos/config-tv)
 *  - android:lockTaskMode="if_whitelisted": once device-owner provisioning
 *    whitelists the app, it enters kiosk automatically
 *  - stateNotNeeded + excludeFromRecents: launcher-style activity
 *
 * Applied at prebuild, so `expo prebuild --clean` always reproduces it.
 */
const { AndroidConfig, withAndroidManifest } = require("expo/config-plugins");

const HOME = "android.intent.category.HOME";
const DEFAULT = "android.intent.category.DEFAULT";

function addCategory(filter, name) {
  filter.category = filter.category ?? [];
  if (!filter.category.some((c) => c.$["android:name"] === name)) {
    filter.category.push({ $: { "android:name": name } });
  }
}

module.exports = function withSignageLauncher(config) {
  return withAndroidManifest(config, (cfg) => {
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(cfg.modResults);
    const filters = activity["intent-filter"] ?? [];
    const main = filters.find((f) =>
      (f.action ?? []).some((a) => a.$["android:name"] === "android.intent.action.MAIN"),
    );
    if (!main) throw new Error("with-signage-launcher: main activity has no MAIN intent-filter");
    addCategory(main, HOME);
    addCategory(main, DEFAULT);

    activity.$["android:lockTaskMode"] = "if_whitelisted";
    activity.$["android:stateNotNeeded"] = "true";
    activity.$["android:excludeFromRecents"] = "true";
    activity.$["android:launchMode"] = "singleTask";
    return cfg;
  });
};
