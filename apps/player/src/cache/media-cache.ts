import type { Manifest } from "@pulse/shared";
import { Directory, File, Paths } from "expo-file-system";
import {
  type CacheIndex,
  evictionPlan,
  localizeManifest,
  missingFiles,
  requiredFiles,
} from "./plan";
import { loadIndex, saveIndex } from "./store";

/** Media lives in the app's documents dir (not "cache"): Android won't purge it under storage pressure. */
const dir = new Directory(Paths.document, "media");
const DAY = 86_400_000;
const CONCURRENCY = 2;

/** Keep at most 3 GB, or 40% of currently free space — whichever is smaller. */
function budgetBytes(index: CacheIndex): number {
  const used = Object.values(index).reduce((s, e) => s + e.bytes, 0);
  const free = Paths.availableDiskSpace || 0;
  return Math.min(3 * 1024 ** 3, Math.max(256 * 1024 ** 2, (free + used) * 0.4));
}

function ensureDir() {
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
}

/** Drop index entries whose file vanished (e.g. storage wiped by a technician). */
function reconcile(index: CacheIndex): CacheIndex {
  const out: CacheIndex = {};
  for (const [k, e] of Object.entries(index)) if (new File(dir, e.file).exists) out[k] = e;
  return out;
}

let index: CacheIndex | null = null;
function getIndex(): CacheIndex {
  if (!index) {
    ensureDir();
    index = reconcile(loadIndex());
    saveIndex(index);
  }
  return index;
}

export function localize(m: Manifest): Manifest {
  return localizeManifest(m, getIndex(), dir.uri);
}

export interface DownloadReport {
  downloaded: number;
  failed: number;
  remaining: number;
}

/**
 * Download every file the manifest needs that isn't on disk yet. Each file is
 * written to a temp name and moved into place, so a power cut never leaves a
 * half-written file that looks complete. Stops early when `deadline` passes
 * (the caller then adopts the manifest with remote URLs for what's missing).
 */
export async function downloadMissing(m: Manifest, deadline: number): Promise<DownloadReport> {
  ensureDir();
  const idx = getIndex();
  const queue = missingFiles(m, idx);
  let downloaded = 0;
  let failed = 0;

  async function worker() {
    for (let item = queue.shift(); item; item = queue.shift()) {
      if (Date.now() > deadline) {
        queue.unshift(item);
        return;
      }
      const tmp = new File(dir, `${item.file}.part`);
      try {
        if (tmp.exists) tmp.delete();
        const got = await File.downloadFileAsync(item.url, tmp, { idempotent: true });
        const final = new File(dir, item.file);
        if (final.exists) final.delete();
        got.move(final);
        idx[item.key] = { file: item.file, bytes: final.size ?? item.bytes, lastUsed: Date.now() };
        saveIndex(idx);
        downloaded++;
      } catch {
        failed++;
        if (tmp.exists) tmp.delete();
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return { downloaded, failed, remaining: queue.length };
}

/** Mark the current manifest's files as used and evict the rest by LRU / budget. */
export function cleanup(m: Manifest): number {
  const idx = getIndex();
  const keep = new Set(requiredFiles(m).map((f) => f.key));
  const now = Date.now();
  for (const k of keep) if (idx[k]) idx[k].lastUsed = now;
  const evict = evictionPlan(idx, keep, {
    budgetBytes: budgetBytes(idx),
    maxIdleMs: 14 * DAY,
    now,
  });
  for (const k of evict) {
    const e = idx[k];
    if (!e) continue;
    try {
      const f = new File(dir, e.file);
      if (f.exists) f.delete();
    } catch {
      /* best effort */
    }
    delete idx[k];
  }
  saveIndex(idx);
  return evict.length;
}

/** Remote command / maintenance menu (Phase 5): wipe all cached media. */
export function clearMediaCache(): void {
  if (dir.exists) dir.delete();
  index = {};
  saveIndex(index);
  ensureDir();
}
