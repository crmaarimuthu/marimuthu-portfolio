import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { advancePhase } from "./pathPhase";

describe("advancePhase", () => {
  it("wraps a forward phase past 1 back into [0, 1)", () => {
    expect(advancePhase(0.95, 0.1)).toBeCloseTo(0.05, 9);
  });

  it("wraps a backwards (negative speed) phase into [0, 1)", () => {
    expect(advancePhase(0, -0.01)).toBeCloseTo(0.99, 9);
    expect(advancePhase(0.02, -1.05)).toBeCloseTo(0.97, 9);
  });

  it("keeps a reversed packet on a closed Catmull-Rom curve for thousands of frames", () => {
    const r = 1.15;
    const curve = new THREE.CatmullRomCurve3(
      [new THREE.Vector3(-r, 0, -r), new THREE.Vector3(r, 0, -r), new THREE.Vector3(r, 0, r), new THREE.Vector3(-r, 0, r)],
      true,
    );
    let t = 0;
    for (let i = 0; i < 5000; i++) {
      t = advancePhase(t, (1 / 60) * -0.11);
      expect(t).toBeGreaterThanOrEqual(0);
      expect(t).toBeLessThan(1);
      expect(() => curve.getPointAt(t)).not.toThrow();
    }
  });
});
