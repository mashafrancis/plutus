import { describe, expect, it } from "vitest";
import { EASE_IN_OUT, EASE_OUT } from "./iso-kit";
import { sample } from "./iso-figure";

describe("isometric sampler", () => {
  it("eases a two-key story with the default bezier", () => {
    const value = sample([0, 10], undefined, [0.23, 1, 0.32, 1], 0.5);
    expect(Number.isFinite(value)).toBe(true);
    expect(value).toBeGreaterThan(5);
    expect(value).toBeLessThan(10);
  });

  it("eases a four-key story with EASE_OUT and EASE_IN_OUT", () => {
    for (const ease of [EASE_OUT, EASE_IN_OUT, "easeInOut"] as const) {
      const value = sample([0, 4, 8, 12], [0, 0.25, 0.75, 1], ease, 0.5);
      expect(Number.isFinite(value)).toBe(true);
      expect(value).toBeGreaterThan(4);
      expect(value).toBeLessThan(8);
    }
  });

  it("uses one ease per segment when the story lists them", () => {
    const value = sample([0, 10, 20], undefined, ["linear", EASE_IN_OUT], 0.75);
    expect(Number.isFinite(value)).toBe(true);
    expect(value).toBeGreaterThan(10);
    expect(value).toBeLessThan(20);
  });
});
