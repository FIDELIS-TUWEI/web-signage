import type { PlayableSlide } from "@pulse/shared";
import { describe, expect, it } from "vitest";
import { nextSlideIndex } from "../src/rotation";

const list = (...keys: string[]) =>
  keys.map(
    (key) => ({ durationSec: 10, slide: { key, template: "clock" } }) as unknown as PlayableSlide,
  );

describe("nextSlideIndex", () => {
  it("continues after the current slide when the list changes", () => {
    expect(nextSlideIndex(list("a", "b", "c"), 1, list("a", "b", "c"))).toBe(2);
    // A slide was inserted before the current one: still continues after "b".
    expect(nextSlideIndex(list("a", "b", "c"), 1, list("x", "a", "b", "c"))).toBe(3);
  });

  it("wraps around", () => {
    expect(nextSlideIndex(list("a", "b"), 1, list("a", "b"))).toBe(0);
  });

  it("keeps position when the current slide disappeared", () => {
    expect(nextSlideIndex(list("a", "b", "c"), 1, list("a", "c"))).toBe(1);
    expect(nextSlideIndex(list("a", "b", "c"), 2, list("a"))).toBe(0);
  });

  it("handles an empty list", () => {
    expect(nextSlideIndex(list("a"), 0, [])).toBe(0);
  });
});

import type { Manifest, Slide } from "@pulse/shared";
import { currentSlideChanged } from "../src/rotation";

describe("currentSlideChanged", () => {
  const clock = (key: string) =>
    ({
      key,
      template: "clock",
      durationSec: 10,
      transition: "fade",
      window: null,
      options: { showWeather: false },
    }) as Slide;
  const promo = {
    key: "p",
    template: "promo",
    promotionId: "x",
    durationSec: 10,
    transition: "fade",
    window: null,
    options: {},
  } as Slide;
  const m = (title: string, slides: Slide[] = [clock("c"), promo]): Manifest => ({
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
    playlists: [{ id: "pl", name: "pl", priority: 1, level: "property", window: null, slides }],
    events: [],
    promotions: {
      x: {
        id: "x",
        title,
        details: "",
        outlet: "bar",
        priceText: null,
        mediaId: null,
        validFrom: null,
        validTo: null,
        terms: null,
      },
    },
    forex: null,
    media: {},
    venues: {},
  });
  const now = new Date();
  const onScreen = (key: string) => ({ durationSec: 10, slide: key === "p" ? promo : clock("c") });

  it("swaps immediately when the visible promotion was edited", () => {
    expect(currentSlideChanged(m("Old"), m("New"), onScreen("p"), now)).toBe(true);
  });

  it("waits for the boundary when a different slide changed", () => {
    expect(currentSlideChanged(m("Old"), m("New"), onScreen("c"), now)).toBe(false);
  });

  it("swaps immediately when the visible slide was removed", () => {
    expect(currentSlideChanged(m("Old"), m("Old", [promo]), onScreen("c"), now)).toBe(true);
  });
});
