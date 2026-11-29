import type { DeviceInfo } from "@pulse/shared";
import * as Application from "expo-application";
import * as Device from "expo-device";
import { Dimensions, PixelRatio } from "react-native";
import { otaInfo } from "./update/ota-info";

/** Non-personal device facts shown in the CMS (model, OS, app version, resolution). */
export function collectDeviceInfo(): DeviceInfo {
  const { width, height } = Dimensions.get("screen");
  const ratio = PixelRatio.get();
  return {
    appVersion: Application.nativeApplicationVersion ?? null,
    buildNumber: Application.nativeBuildVersion ?? null,
    ...otaInfo(),
    androidVersion: Device.osVersion ?? null,
    model: [Device.manufacturer, Device.modelName].filter(Boolean).join(" ") || null,
    abi: Device.supportedCpuArchitectures?.[0] ?? null,
    isTv: Device.deviceType === Device.DeviceType.TV,
    resolution: `${Math.round(width * ratio)}x${Math.round(height * ratio)}`,
  };
}
