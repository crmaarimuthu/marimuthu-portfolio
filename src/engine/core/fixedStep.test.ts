import { describe, expect, it } from "vitest";
import { FixedStepper, lerpAngle } from "./fixedStep";

describe("FixedStepper", () => {
  it("runs the same number of steps regardless of frame rate", () => {
    for (const fps of [30, 60, 144]) {
      const s = new FixedStepper(1 / 120);
      let steps = 0;
      for (let i = 0; i < fps; i++) s.advance(1 / fps, () => steps++);
      expect(Math.abs(steps - 120), `${fps} fps`).toBeLessThanOrEqual(1);
    }
  });

  it("always simulates with the fixed step", () => {
    const s = new FixedStepper(1 / 120);
    const seen = new Set<number>();
    s.advance(0.037, (h) => seen.add(h));
    expect([...seen]).toEqual([1 / 120]);
  });

  it("caps catch-up after a long stall (no spiral of death)", () => {
    const s = new FixedStepper(1 / 120, 8);
    let steps = 0;
    s.advance(5, () => steps++);
    expect(steps).toBe(8);
    expect(s.alpha()).toBeLessThanOrEqual(1);
  });

  it("returns an interpolation factor in [0, 1] and ignores bad dt", () => {
    const s = new FixedStepper(1 / 120);
    const a = s.advance(1 / 240, () => undefined);
    expect(a).toBeCloseTo(0.5);
    expect(s.advance(NaN, () => { throw new Error("must not step"); })).toBeCloseTo(0.5);
    expect(s.advance(-1, () => { throw new Error("must not step"); })).toBeCloseTo(0.5);
  });
});

describe("lerpAngle", () => {
  it("takes the short way across ±π", () => {
    expect(lerpAngle(Math.PI - 0.1, -Math.PI + 0.1, 0.5)).toBeCloseTo(Math.PI);
  });
});
