import type { Manifest } from "@pulse/shared";
import {
  cacheCoverage,
  evictionPlan,
  fileKey,
  localizeManifest,
  missingFiles,
  requiredFiles,
  signalDelayMs,
} from "../src/cache/plan";

const media = (
  id: string,
  kind: "image" | "video",
  url: string,
  bytes: number,
  posterUrl: string | null = null,
) => ({
  id,
  kind,
  url,
  originalUrl: url,
  posterUrl,
  checksum: null,
  bytes,
  width: null,
  height: null,
  durationSec: null,
});

function manifest(m: Manifest["media"]): Manifest {
  return {
    schema: 1,
    source: "published",
    contentVersion: 1,
    generatedAt: "",
    property: {
      id: "p",
      name: "Hotel",
      timezone: "Africa/Nairobi",
      themeKey: "neutral",
      logoMediaId: null,
      maintenancePinHash: null,
      weatherEnabled: false,
    },
    screen: {
      id: "s",
      name: "S",
      orientation: "landscape",
      zoneId: null,
      zoneName: null,
      settings: { showClock: true, showWeather: false, volume: 0, kioskEnabled: false },
    },
    playlists: [],
    events: [],
    promotions: {},
    forex: null,
    media: m,
    venues: {},
  };
}

const IMG = "https://res.cloudinary.com/x/image/upload/v1/pulse/p/hero";
const VID = "https://res.cloudinary.com/x/video/upload/v2/pulse/p/promo.mp4";
const POSTER = "https://res.cloudinary.com/x/video/upload/so_1/v2/pulse/p/promo.jpg";

describe("required files", () => {
  const m = manifest({
    a: media("a", "image", IMG, 100),
    v: media("v", "video", VID, 5000, POSTER),
  });

  it("includes video posters and picks sensible extensions", () => {
    const files = requiredFiles(m);
    expect(files).toHaveLength(3);
    expect(files.find((f) => f.url === VID)?.file).toMatch(/^v-.+\.mp4$/);
    expect(files.find((f) => f.url === POSTER)?.file).toMatch(/\.jpg$/);
    expect(files.find((f) => f.url === IMG)?.file).toMatch(/\.webp$/);
  });

  it("downloads only what's missing, smallest first", () => {
    const index = { [fileKey(IMG)]: { file: "a.webp", bytes: 100, lastUsed: 0 } };
    expect(missingFiles(m, index).map((f) => f.url)).toEqual([POSTER, VID]);
    expect(cacheCoverage(m, index)).toEqual({ total: 3, cached: 1 });
  });

  it("re-downloads when a file is replaced (new URL version)", () => {
    const index = { [fileKey(IMG)]: { file: "a.webp", bytes: 100, lastUsed: 0 } };
    const replaced = manifest({ a: media("a", "image", IMG.replace("v1", "v9"), 100) });
    expect(missingFiles(replaced, index)).toHaveLength(1);
  });

  it("ignores non-https URLs", () => {
    expect(requiredFiles(manifest({ a: media("a", "image", "http://insecure/x.png", 1) }))).toEqual(
      [],
    );
  });
});

describe("localizeManifest", () => {
  it("points cached media at local files and leaves the rest remote", () => {
    const m = manifest({
      a: media("a", "image", IMG, 100),
      v: media("v", "video", VID, 5000, POSTER),
    });
    const index = { [fileKey(VID)]: { file: "v-1.mp4", bytes: 5000, lastUsed: 0 } };
    const local = localizeManifest(m, index, "file:///data/media");
    expect(local.media.v?.url).toBe("file:///data/media/v-1.mp4");
    expect(local.media.v?.posterUrl).toBe(POSTER);
    expect(local.media.a?.url).toBe(IMG);
    expect(m.media.v?.url).toBe(VID); // input untouched
  });
});

describe("evictionPlan", () => {
  const now = 1_000_000_000;
  const day = 86_400_000;
  const index = {
    keepMe: { file: "k", bytes: 600, lastUsed: now - 30 * day },
    stale: { file: "s", bytes: 10, lastUsed: now - 20 * day },
    old: { file: "o", bytes: 300, lastUsed: now - 3 * day },
    recent: { file: "r", bytes: 300, lastUsed: now - day },
  };

  it("never evicts what the current manifest needs and drops long-idle files", () => {
    const out = evictionPlan(index, new Set(["keepMe"]), {
      budgetBytes: 10_000,
      maxIdleMs: 14 * day,
      now,
    });
    expect(out).toEqual(["stale"]);
  });

  it("evicts least-recently-used until under budget", () => {
    const out = evictionPlan(index, new Set(["keepMe"]), {
      budgetBytes: 1000,
      maxIdleMs: 14 * day,
      now,
    });
    expect(out.sort()).toEqual(["old", "stale"]);
  });
});

describe("signalDelayMs", () => {
  it("stays well inside the 2-second budget", () => {
    expect(signalDelayMs(() => 0)).toBe(150);
    expect(signalDelayMs(() => 1)).toBe(750);
  });
});
