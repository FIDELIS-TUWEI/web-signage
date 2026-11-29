import type { Manifest, ManifestMedia } from "@pulse/shared";

/**
 * Pure planning logic for the on-device media cache (no I/O, unit-tested).
 * The side-effecting part lives in media-cache.ts.
 */

export interface CacheEntry {
  /** File name inside the cache directory. */
  file: string;
  bytes: number;
  /** Epoch ms — refreshed whenever a manifest still needs the file (LRU). */
  lastUsed: number;
}

/** key → entry. Key changes when the remote URL changes (new upload / version). */
export type CacheIndex = Record<string, CacheEntry>;

export interface RequiredFile {
  key: string;
  url: string;
  bytes: number;
  file: string;
}

/** djb2 → base36: short, stable, filesystem-safe. */
export function hashString(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

function extOf(url: string, fallback: string): string {
  const m = /\.([a-z0-9]{2,5})(?:$|\?)/i.exec(url.split("/").pop() ?? "");
  return (m?.[1] ?? fallback).toLowerCase();
}

export function fileKey(url: string): string {
  return hashString(url);
}

function requiredFor(media: ManifestMedia): RequiredFile[] {
  const out: RequiredFile[] = [];
  const add = (url: string | null, bytes: number, fallbackExt: string) => {
    if (!url || !/^https:\/\//.test(url)) return;
    const key = fileKey(url);
    out.push({ key, url, bytes, file: `${media.id}-${key}.${extOf(url, fallbackExt)}` });
  };
  add(media.url, media.bytes, media.kind === "video" ? "mp4" : "webp");
  if (media.kind === "video") add(media.posterUrl, 0, "jpg");
  return out;
}

/** Every file a manifest needs, de-duplicated. */
export function requiredFiles(m: Manifest): RequiredFile[] {
  const seen = new Map<string, RequiredFile>();
  for (const media of Object.values(m.media))
    for (const f of requiredFor(media)) seen.set(f.key, f);
  return [...seen.values()];
}

/** Files to download: needed but not yet cached. Smallest first, so most slides become available soonest. */
export function missingFiles(m: Manifest, index: CacheIndex): RequiredFile[] {
  return requiredFiles(m)
    .filter((f) => !index[f.key])
    .sort((a, b) => a.bytes - b.bytes);
}

/**
 * LRU eviction: never touch files the current manifest needs; drop anything
 * unused for `maxIdleMs`; then, oldest first, until under budget.
 */
export function evictionPlan(
  index: CacheIndex,
  keep: Set<string>,
  opts: { budgetBytes: number; maxIdleMs: number; now: number },
): string[] {
  const evict = new Set<string>();
  for (const [key, e] of Object.entries(index)) {
    if (!keep.has(key) && opts.now - e.lastUsed > opts.maxIdleMs) evict.add(key);
  }
  let total = Object.entries(index)
    .filter(([k]) => !evict.has(k))
    .reduce((sum, [, e]) => sum + e.bytes, 0);
  const candidates = Object.entries(index)
    .filter(([k]) => !keep.has(k) && !evict.has(k))
    .sort(([, a], [, b]) => a.lastUsed - b.lastUsed);
  for (const [key, e] of candidates) {
    if (total <= opts.budgetBytes) break;
    evict.add(key);
    total -= e.bytes;
  }
  return [...evict];
}

/** Manifest copy whose media URLs point at local files when cached (remote URL otherwise). */
export function localizeManifest(m: Manifest, index: CacheIndex, dirUri: string): Manifest {
  const base = dirUri.endsWith("/") ? dirUri : `${dirUri}/`;
  const local = (url: string | null) => {
    if (!url) return url;
    const e = index[fileKey(url)];
    return e ? base + e.file : url;
  };
  const media: Manifest["media"] = {};
  for (const [id, item] of Object.entries(m.media)) {
    media[id] = { ...item, url: local(item.url) ?? item.url, posterUrl: local(item.posterUrl) };
  }
  return { ...m, media };
}

/** How many required files are cached — drives "adopt now vs. wait for downloads". */
export function cacheCoverage(m: Manifest, index: CacheIndex): { total: number; cached: number } {
  const req = requiredFiles(m);
  return { total: req.length, cached: req.filter((f) => index[f.key]).length };
}

/** Debounce + jitter so dozens of screens don't hit the API in the same millisecond. */
export function signalDelayMs(random = Math.random, base = 150, jitter = 600): number {
  return Math.round(base + random() * jitter);
}
