import { useSyncExternalStore } from "react";

/**
 * Tiny shared store between the play screen (which owns sync, playback and
 * the heartbeat) and the maintenance menu (a separate route). Avoids pulling
 * in a state library for a handful of values and actions.
 */
export interface Diagnostics {
  screenName: string | null;
  zoneName: string | null;
  propertyName: string | null;
  contentVersion: number | null;
  online: boolean;
  realtime: string;
  lastSyncAt: number | null;
  lastHeartbeatAt: number | null;
  kioskActive: boolean;
  deviceOwner: boolean;
  appVersion: string | null;
  telemetry: Record<string, unknown>;
  maintenancePinHash: string | null;
}

export interface DeviceActions {
  forceSync(): void;
  clearCache(): Promise<void>;
  identify(seconds?: number): void;
  setKiosk(on: boolean): Promise<void>;
  restart(): Promise<void>;
  unpair(): Promise<void>;
  releaseDeviceOwner(): Promise<void>;
}

let diag: Diagnostics = {
  screenName: null,
  zoneName: null,
  propertyName: null,
  contentVersion: null,
  online: true,
  realtime: "off",
  lastSyncAt: null,
  lastHeartbeatAt: null,
  kioskActive: false,
  deviceOwner: false,
  appVersion: null,
  telemetry: {},
  maintenancePinHash: null,
};
let actions: DeviceActions | null = null;
const listeners = new Set<() => void>();

export function updateDiagnostics(patch: Partial<Diagnostics>) {
  diag = { ...diag, ...patch };
  for (const l of listeners) l();
}

export function getDiagnostics(): Diagnostics {
  return diag;
}

export function useDiagnostics(): Diagnostics {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => diag,
  );
}

export function registerActions(a: DeviceActions | null) {
  actions = a;
}

export function deviceActions(): DeviceActions | null {
  return actions;
}
