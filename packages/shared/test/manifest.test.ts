import { describe, expect, it } from "vitest";
import {
  activePlaylist,
  eventsForBoard,
  type Manifest,
  type ManifestPlaylist,
  playableSlides,
} from "../src/manifest";
import { zonedLocalToUtc } from "../src/schedule";
import type { Slide } from "../src/schemas/content";

const TZ = "Africa/Nairobi";
const at = (local: string) => zonedLocalToUtc(local, TZ);
const iso = (local: string) => at(local).toISOString();

function manifest(over: Partial<Manifest> = {}): Manifest {
  return {
    schema: 1,
    source: "published",
    contentVersion: 1,
    generatedAt: new Date().toISOString(),
    property: {
      id: "p",
      name: "Test Hotel",
      timezone: TZ,
      themeKey: "neutral",
      logoMediaId: null,
      maintenancePinHash: null,
      weatherEnabled: false,
    },
    screen: {
      id: "s",
      name: "Lobby 1",
      orientation: "landscape",
      zoneId: "z",
      zoneName: "Lobby",
      settings: { showClock: true, showWeather: false, volume: 0, kioskEnabled: false },
    },
    playlists: [],
    events: [],
    promotions: {},
    forex: null,
    media: {},
    venues: {},
    ...over,
  };
}

const clock = (key: string, extra: Record<string, unknown> = {}) =>
  ({
    key,
    template: "clock",
    durationSec: 10,
    transition: "fade",
    window: null,
    options: { showWeather: false },
    ...extra,
  }) as Slide;

const playlist = (id: string, over: Partial<ManifestPlaylist> = {}): ManifestPlaylist => ({
  id,
  name: id,
  priority: 1,
  level: "property",
  window: null,
  slides: [clock(`${id}-1`)],
  ...over,
});

describe("activePlaylist", () => {
  it("picks the highest priority, then the most specific target", () => {
    const m = manifest({
      playlists: [
        playlist("property", { priority: 1 }),
        playlist("zone", { priority: 1, level: "zone" }),
        playlist("urgent", { priority: 5 }),
      ],
    });
    expect(activePlaylist(m, new Date())?.id).toBe("urgent");
    m.playlists.pop();
    expect(activePlaylist(m, new Date())?.id).toBe("zone");
  });

  it("switches by assignment window without a push", () => {
    const m = manifest({
      playlists: [
        playlist("day", { priority: 1 }),
        playlist("breakfast", { priority: 2, window: { startTime: "06:00", endTime: "10:30" } }),
      ],
    });
    expect(activePlaylist(m, at("2026-12-01T07:00"))?.id).toBe("breakfast");
    expect(activePlaylist(m, at("2026-12-01T11:00"))?.id).toBe("day");
  });
});

describe("playableSlides", () => {
  it("drops slides outside their window, missing media and expired promotions", () => {
    const m = manifest({
      media: {
        img: {
          id: "img",
          kind: "image",
          url: "u",
          originalUrl: "u",
          posterUrl: null,
          checksum: null,
          bytes: 1,
          width: 1,
          height: 1,
          durationSec: null,
        },
      },
      promotions: {
        live: {
          id: "live",
          title: "Live",
          details: "",
          outlet: "bar",
          priceText: null,
          mediaId: null,
          validFrom: null,
          validTo: iso("2026-12-31T00:00"),
          terms: null,
        },
        old: {
          id: "old",
          title: "Old",
          details: "",
          outlet: "bar",
          priceText: null,
          mediaId: null,
          validFrom: null,
          validTo: iso("2026-11-01T00:00"),
          terms: null,
        },
      },
      playlists: [
        playlist("p", {
          slides: [
            {
              key: "m1",
              template: "media",
              mediaId: "img",
              durationSec: 8,
              transition: "fade",
              window: null,
              options: { fit: "cover", playFull: true },
            },
            {
              key: "m2",
              template: "media",
              mediaId: "gone",
              durationSec: 8,
              transition: "fade",
              window: null,
              options: { fit: "cover", playFull: true },
            },
            {
              key: "p1",
              template: "promo",
              promotionId: "live",
              durationSec: 8,
              transition: "fade",
              window: null,
              options: {},
            },
            {
              key: "p2",
              template: "promo",
              promotionId: "old",
              durationSec: 8,
              transition: "fade",
              window: null,
              options: {},
            },
            clock("c1", { window: { startTime: "22:00", endTime: "23:00" } }),
            {
              key: "f1",
              template: "forex_board",
              durationSec: 8,
              transition: "fade",
              window: null,
              options: { title: null },
            },
          ] as Slide[],
        }),
      ],
    });
    expect(playableSlides(m, at("2026-12-01T12:00")).map((p) => p.slide.key)).toEqual(["m1", "p1"]);
  });

  it("uses a video's own length when it plays to the end", () => {
    const m = manifest({
      media: {
        v: {
          id: "v",
          kind: "video",
          url: "u",
          originalUrl: "u",
          posterUrl: null,
          checksum: null,
          bytes: 1,
          width: 1,
          height: 1,
          durationSec: 31.4,
        },
      },
      playlists: [
        playlist("p", {
          slides: [
            {
              key: "v1",
              template: "media",
              mediaId: "v",
              durationSec: 10,
              transition: "fade",
              window: null,
              options: { fit: "cover", playFull: true },
            },
          ] as Slide[],
        }),
      ],
    });
    expect(playableSlides(m, new Date())[0]?.durationSec).toBe(32);
  });

  it("returns nothing when no playlist is assigned", () => {
    expect(playableSlides(manifest(), new Date())).toEqual([]);
  });
});

describe("eventsForBoard", () => {
  const ev = (id: string, start: string, end: string, extra = {}) => ({
    id,
    title: id,
    description: "",
    venue: "Kilimanjaro",
    startAt: iso(start),
    endAt: iso(end),
    hostName: null,
    hostLogoMediaId: null,
    imageMediaId: null,
    showFrom: null,
    showUntil: null,
    ...extra,
  });
  const m = manifest({
    venues: { v1: "Kilimanjaro", v2: "Mara" },
    events: [
      ev("morning", "2026-12-01T08:00", "2026-12-01T10:00"),
      ev("evening", "2026-12-01T18:00", "2026-12-01T22:00"),
      ev("tomorrow", "2026-12-02T09:00", "2026-12-02T12:00"),
      ev("teaser", "2026-12-05T19:00", "2026-12-05T23:00", { showFrom: iso("2026-11-30T00:00") }),
      ev("mara", "2026-12-01T14:00", "2026-12-01T15:00", { venue: "Mara" }),
    ],
  });
  const now = at("2026-12-01T12:00");

  it("shows today's events until they end, plus explicitly promoted ones", () => {
    expect(eventsForBoard(m, { range: "today" }, now).map((e) => e.id)).toEqual([
      "mara",
      "evening",
      "teaser",
    ]);
  });

  it("supports a 7-day view and venue filter", () => {
    expect(eventsForBoard(m, { range: "next7" }, now).map((e) => e.id)).toEqual([
      "mara",
      "evening",
      "tomorrow",
      "teaser",
    ]);
    expect(eventsForBoard(m, { range: "today", venueId: "v2" }, now).map((e) => e.id)).toEqual([
      "mara",
    ]);
  });
});

import { slideFingerprint } from "../src/manifest";

describe("slideFingerprint", () => {
  const promoSlide = {
    key: "p1",
    template: "promo",
    promotionId: "x",
    durationSec: 8,
    transition: "fade",
    window: null,
    options: {},
  } as Slide;
  const base = () =>
    manifest({
      promotions: {
        x: {
          id: "x",
          title: "A",
          details: "",
          outlet: "bar",
          priceText: null,
          mediaId: null,
          validFrom: null,
          validTo: null,
          terms: null,
        },
      },
      forex: { rates: [{ code: "USD", buy: 1, sell: 2 }], note: null, updatedAt: null },
    });

  it("changes when the slide's own data changes", () => {
    const a = base();
    const b = base();
    b.promotions.x!.title = "B";
    expect(slideFingerprint(a, promoSlide)).not.toBe(slideFingerprint(b, promoSlide));
  });

  it("ignores changes to data the slide doesn't use", () => {
    const a = base();
    const b = base();
    b.forex!.rates[0]!.buy = 5;
    expect(slideFingerprint(a, promoSlide)).toBe(slideFingerprint(b, promoSlide));
  });
});
