import { describe, expect, it } from "vitest";
import { hornGain } from "./AudioEngine";

describe("horn falloff", () => {
  it("is loudest close by, falls off smoothly and is silent beyond 70 m", () => {
    expect(hornGain(0)).toBeCloseTo(0.4, 5);
    expect(hornGain(10)).toBeGreaterThan(hornGain(30));
    expect(hornGain(30)).toBeGreaterThan(hornGain(60));
    expect(hornGain(70)).toBe(0);
    expect(hornGain(200)).toBe(0);
  });
});
