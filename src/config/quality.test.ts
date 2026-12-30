import { beforeEach, describe, expect, it } from "vitest";
import {
  clearPersistedQualityOverride,
  gpuQualityCeiling,
  persistQualityOverride,
  readPersistedQualityOverride,
  selectInitialQualityLevel,
} from "./quality";

describe("selectInitialQualityLevel", () => {
  it("selects LOW for low-memory mobile devices", () => {
    const level = selectInitialQualityLevel({
      deviceMemoryGB: 2,
      hardwareConcurrency: 4,
      isMobileUserAgent: true,
      viewportWidth: 375,
    });
    expect(level).toBe("LOW");
  });

  it("selects MEDIUM for typical mobile devices", () => {
    const level = selectInitialQualityLevel({
      deviceMemoryGB: 4,
      hardwareConcurrency: 6,
      isMobileUserAgent: true,
      viewportWidth: 780,
    });
    expect(level).toBe("MEDIUM");
  });

  it("selects ULTRA for high-end desktops", () => {
    const level = selectInitialQualityLevel({
      deviceMemoryGB: 16,
      hardwareConcurrency: 16,
      isMobileUserAgent: false,
      viewportWidth: 2560,
    });
    expect(level).toBe("ULTRA");
  });

  it("selects LOW for low-end desktops", () => {
    const level = selectInitialQualityLevel({
      deviceMemoryGB: 2,
      hardwareConcurrency: 2,
      isMobileUserAgent: false,
      viewportWidth: 1280,
    });
    expect(level).toBe("LOW");
  });

  it("does not select ULTRA purely because of a high-resolution viewport", () => {
    const level = selectInitialQualityLevel({
      deviceMemoryGB: 2,
      hardwareConcurrency: 2,
      isMobileUserAgent: false,
      viewportWidth: 3840,
    });
    expect(level).toBe("LOW");
  });
});

describe("quality override persistence", () => {
  beforeEach(() => {
    clearPersistedQualityOverride();
  });

  it("returns null when no override has been persisted", () => {
    expect(readPersistedQualityOverride()).toBeNull();
  });

  it("round-trips a persisted override", () => {
    persistQualityOverride("HIGH");
    expect(readPersistedQualityOverride()).toBe("HIGH");
  });

  it("clears a persisted override", () => {
    persistQualityOverride("ULTRA");
    clearPersistedQualityOverride();
    expect(readPersistedQualityOverride()).toBeNull();
  });

  it("ignores corrupted storage values", () => {
    window.localStorage.setItem("portfolio.qualityOverride", "NOT_A_LEVEL");
    expect(readPersistedQualityOverride()).toBeNull();
  });
});

describe("gpuQualityCeiling", () => {
  it("returns null when the renderer string is unavailable", () => {
    expect(gpuQualityCeiling(null)).toBeNull();
    expect(gpuQualityCeiling("")).toBeNull();
  });
  it("caps software rasterisers and pre-Xe Intel iGPUs at LOW", () => {
    expect(gpuQualityCeiling("Google SwiftShader")).toBe("LOW");
    expect(gpuQualityCeiling("ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)")).toBe("LOW");
    expect(gpuQualityCeiling("ANGLE (Intel, Intel(R) HD Graphics 520 Direct3D11)")).toBe("LOW");
  });
  it("allows MEDIUM on Iris / integrated Radeon and HIGH+ on discrete GPUs", () => {
    expect(gpuQualityCeiling("ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11)")).toBe("MEDIUM");
    expect(gpuQualityCeiling("ANGLE (NVIDIA, NVIDIA GeForce GTX 1060 6GB Direct3D11)")).toBe("HIGH");
    expect(gpuQualityCeiling("ANGLE (NVIDIA, NVIDIA GeForce RTX 3080 Direct3D11)")).toBe("ULTRA");
  });
  it("never raises the CPU/memory heuristic, only lowers it", () => {
    const base = { deviceMemoryGB: 16, hardwareConcurrency: 16, isMobileUserAgent: false, viewportWidth: 1920 };
    expect(selectInitialQualityLevel({ ...base, gpuRenderer: "Intel(R) UHD Graphics 620" })).toBe("LOW");
    expect(selectInitialQualityLevel({ ...base, deviceMemoryGB: 2, gpuRenderer: "NVIDIA GeForce RTX 4090" })).toBe("LOW");
    expect(selectInitialQualityLevel({ ...base, gpuRenderer: null })).toBe("ULTRA");
  });
});
