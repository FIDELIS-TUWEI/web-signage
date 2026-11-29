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
