import * as SecureStore from "expo-secure-store";

const TOKEN_KEY = "pulse.deviceToken";
const SCREEN_KEY = "pulse.screenId";

/** Device token lives in the Android Keystore-backed secure store, never in plain storage. */
export async function getDeviceToken(): Promise<string | null> {
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export async function saveDevice(token: string, screenId: string): Promise<void> {
  await SecureStore.setItemAsync(TOKEN_KEY, token);
  await SecureStore.setItemAsync(SCREEN_KEY, screenId);
}

export async function clearDevice(): Promise<void> {
  await SecureStore.deleteItemAsync(TOKEN_KEY);
  await SecureStore.deleteItemAsync(SCREEN_KEY);
}
