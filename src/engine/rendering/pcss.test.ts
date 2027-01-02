import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { installPcss, pcssInstalled, pcssShadowRadius } from "./pcss";

describe("PCSS shadow chunk patch", () => {
  it("finds three r185's hardware-compare PCF function and patches it once", () => {
    expect(installPcss()).toBe(true);
    expect(pcssInstalled()).toBe(true);
    const chunk = THREE.ShaderChunk.shadowmap_pars_fragment;
    expect(chunk).toContain("float getShadowPCSS(");
    expect(chunk.split("float getShadowPCSS(").length).toBe(2);
    // The stock PCF path is still there for radius < 100.
    expect(chunk).toContain("vogelDiskSample( 4, 5, phi )");
    // Idempotent.
    installPcss();
    expect(THREE.ShaderChunk.shadowmap_pars_fragment).toBe(chunk);
  });

  it("encodes the penumbra scale above the PCF radius range", () => {
    const cam = new THREE.OrthographicCamera(-48, 48, 48, -48, 1, 264);
    const r = pcssShadowRadius(cam, 0.03);
    expect(r).toBeGreaterThan(100);
    // (263 * 0.03 / 96) * 1000 + 100
    expect(r).toBeCloseTo(100 + (263 * 0.03 / 96) * 1000, 6);
  });
});
