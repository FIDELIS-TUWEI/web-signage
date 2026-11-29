import { requireOptionalNativeModule } from "expo-modules-core";

export interface MemoryInfo {
  totalMb: number;
  availMb: number;
  lowMemory: boolean;
  appPssMb: number;
  jsHeapLimitMb: number;
}

interface PulseKioskNative {
  isDeviceOwner(): boolean;
  isKioskActive(): boolean;
  startKiosk(): Promise<boolean>;
  stopKiosk(): Promise<boolean>;
  clearDeviceOwner(): Promise<boolean>;
  getMemoryInfo(): MemoryInfo;
  getDeviceUptimeSec(): number;
  restartApp(): Promise<void>;
}

/** null in Jest / Expo Go / non-Android builds — every caller must degrade gracefully. */
const native = requireOptionalNativeModule<PulseKioskNative>("PulseKiosk");

export const kioskAvailable = native !== null;

export const isDeviceOwner = (): boolean => native?.isDeviceOwner() ?? false;
export const isKioskActive = (): boolean => native?.isKioskActive() ?? false;
export const startKiosk = async (): Promise<boolean> => (native ? native.startKiosk() : false);
export const stopKiosk = async (): Promise<boolean> => (native ? native.stopKiosk() : false);
export const clearDeviceOwner = async (): Promise<boolean> =>
  native ? native.clearDeviceOwner() : false;
export const getMemoryInfo = (): MemoryInfo | null => native?.getMemoryInfo() ?? null;
export const getDeviceUptimeSec = (): number | null => native?.getDeviceUptimeSec() ?? null;
export const restartApp = async (): Promise<void> => {
  if (native) await native.restartApp();
};
