import { describe, expect, it } from "vitest";
import { skyIrradianceScale } from "./solar";

describe("skyIrradianceScale", () => {
  it("leaves mid-afternoon and lower suns unchanged", () => {
    expect(skyIrradianceScale(0.35)).toBeCloseTo(1, 6);
    expect(skyIrradianceScale(0.1)).toBe(1);
    expect(skyIrradianceScale(-0.2)).toBe(1);
  });

  it("dims the noon sky IBL by the Preetham sun-radiance ratio", () => {
    const noon = skyIrradianceScale(0.9);
    expect(noon).toBeGreaterThan(0.38);
    expect(noon).toBeLessThan(0.5);
  });

  it("is monotonic in sun elevation above the reference", () => {
    let prev = 1;
    for (let y = 0.35; y <= 1; y += 0.05) {
      const s = skyIrradianceScale(y);
      expect(s).toBeLessThanOrEqual(prev + 1e-9);
      prev = s;
    }
  });
});
