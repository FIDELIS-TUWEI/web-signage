import type { Manifest } from "@pulse/shared";
import { createMMKV } from "react-native-mmkv";
import type { CacheIndex } from "./plan";

/**
 * Small, fast, synchronous local state (MMKV). Big files live on disk
 * (media-cache.ts); here we keep the last manifest so a screen that reboots
 * without internet starts playing immediately.
 */
const kv = createMMKV({ id: "pulse-player" });

const K = {
  manifest: "manifest.v1",
  etag: "manifest.etag",
  syncedAt: "manifest.syncedAt",
  index: "media.index.v1",
} as const;

function readJson<T>(key: string): T | null {
  const raw = kv.getString(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    kv.remove(key);
    return null;
  }
}

export function loadCachedManifest(): {
  manifest: Manifest;
  etag: string | null;
  syncedAt: number | null;
} | null {
  const manifest = readJson<Manifest>(K.manifest);
  if (!manifest || manifest.schema !== 1) return null;
  return {
    manifest,
    etag: kv.getString(K.etag) ?? null,
    syncedAt: kv.getNumber(K.syncedAt) ?? null,
  };
}

export function saveManifest(manifest: Manifest, etag: string | null): void {
  kv.set(K.manifest, JSON.stringify(manifest));
  if (etag) kv.set(K.etag, etag);
  else kv.remove(K.etag);
  kv.set(K.syncedAt, Date.now());
}

export function markSynced(): void {
  kv.set(K.syncedAt, Date.now());
}

export function loadIndex(): CacheIndex {
  return readJson<CacheIndex>(K.index) ?? {};
}

export function saveIndex(index: CacheIndex): void {
  kv.set(K.index, JSON.stringify(index));
}

/** Unpair / "clear cache": forget everything about content. */
export function clearContentState(): void {
  for (const key of Object.values(K)) kv.remove(key);
}
