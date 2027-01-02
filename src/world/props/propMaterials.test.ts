import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { glowMaterial, propMaterial } from "./propMaterials";

describe("prop materials", () => {
  it("replaces transmission glass with cached alpha-blended glass", () => {
    const glass = new THREE.MeshPhysicalMaterial({ name: "wall_clock_glass", transmission: 1, opacity: 1 });
    const out = propMaterial(glass) as THREE.MeshPhysicalMaterial;
    expect(out).not.toBe(glass);
    expect(out.transmission).toBe(0);
    expect(out.transparent).toBe(true);
    expect(out.opacity).toBeLessThanOrEqual(0.3);
    expect(out.depthWrite).toBe(false);
    expect(propMaterial(glass)).toBe(out);
    expect(glass.transmission).toBe(1);
  });

  it("leaves ordinary materials alone", () => {
    const wood = new THREE.MeshStandardMaterial({ name: "oak" });
    expect(propMaterial(wood)).toBe(wood);
    expect(glowMaterial(wood, "#ffcf8a")).toBe(wood);
  });

  it("lights lamp shades as opaque emissive, shared per colour", () => {
    const shade = new THREE.MeshPhysicalMaterial({ name: "hanging_industrial_lamp_glass", transparent: true, opacity: 0.4 });
    const lit = glowMaterial(propMaterial(shade), "#ffcf8a") as THREE.MeshPhysicalMaterial;
    expect(lit.emissive.getHexString()).toBe("ffcf8a");
    expect(lit.emissiveIntensity).toBeGreaterThan(1);
    expect(lit.transparent).toBe(false);
    expect(lit.transmission).toBe(0);
    expect(glowMaterial(propMaterial(shade), "#ffcf8a")).toBe(lit);
  });
});
