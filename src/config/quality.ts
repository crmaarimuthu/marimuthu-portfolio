export type QualityLevel = "LOW" | "MEDIUM" | "HIGH" | "ULTRA";

export type TextureQualityHint = "LOW" | "MEDIUM" | "HIGH";

export interface QualityProfile {
  level: QualityLevel;
  pixelRatioCap: number;
  shadows: boolean;
  shadowMapSize: number;
  drawDistance: number;
  antialias: boolean;
  environmentDetail: "LOW" | "MEDIUM" | "HIGH";
  /** Placeholder budgets consumed by later milestones (NPC/traffic systems). */
  npcBudget: number;
  trafficBudget: number;
  textureQualityHint: TextureQualityHint;
  postProcessingAllowed: boolean;
  /** Real dynamic lights re-targeted to the nearest emitters (see LightPool). */
  lightPoolSize: number;
  /** Screen-space ambient occlusion (N8AO, GTAO-style horizon sampling). */
  ambientOcclusion: "off" | "half" | "full";
  /** Texture anisotropic filtering samples. */
  anisotropy: number;
  /** Multiplier on instanced vegetation counts. */
  vegetationDensity: number;
  /** Ocean shading: flat (no vertex waves) → Gerstner waves + foam + sun glint. */
  waterQuality: "flat" | "waves" | "full";
  /** Procedural cloud dome samples (0 = flat sky colour). */
  cloudSteps: number;
  /** Lowest render scale dynamic resolution may drop to. */
  minRenderScale: number;
  pedestrianCount: number;
  trafficCount: number;
  /** Screen-space light-shaft samples (0 = volumetric light off). */
  volumetricLightSamples: number;
  /** Planar reflection render-target scale (0 = off). */
  reflectionScale: number;
  /** Percentage-closer soft shadows (contact-hardening). */
  pcss: boolean;
  /** Ray-marched cloud steps (0 = 2.5D dome only). */
  cloudMarchSteps: number;
  /** GPU particles for dust, spray and mist (0 = off). */
  particleBudget: number;
}

export const QUALITY_PROFILES: Record<QualityLevel, QualityProfile> = {
  LOW: {
    level: "LOW",
    pixelRatioCap: 1,
    shadows: false,
    shadowMapSize: 512,
    drawDistance: 320,
    antialias: false,
    environmentDetail: "LOW",
    npcBudget: 0,
    trafficBudget: 0,
    textureQualityHint: "LOW",
    postProcessingAllowed: false,
    lightPoolSize: 0,
    ambientOcclusion: "off",
    anisotropy: 2,
    vegetationDensity: 0.35,
    waterQuality: "flat",
    cloudSteps: 0,
    minRenderScale: 0.6,
    pedestrianCount: 4,
    trafficCount: 3,
    volumetricLightSamples: 0,
    reflectionScale: 0,
    pcss: false,
    cloudMarchSteps: 0,
    particleBudget: 0,
  },
  MEDIUM: {
    level: "MEDIUM",
    pixelRatioCap: 1.25,
    shadows: true,
    shadowMapSize: 1024,
    drawDistance: 600,
    antialias: false,
    environmentDetail: "MEDIUM",
    npcBudget: 10,
    trafficBudget: 5,
    textureQualityHint: "MEDIUM",
    postProcessingAllowed: true,
    lightPoolSize: 2,
    ambientOcclusion: "off",
    anisotropy: 4,
    vegetationDensity: 0.65,
    waterQuality: "waves",
    cloudSteps: 1,
    minRenderScale: 0.65,
    pedestrianCount: 8,
    trafficCount: 6,
    volumetricLightSamples: 0,
    reflectionScale: 0,
    pcss: false,
    cloudMarchSteps: 0,
    particleBudget: 600,
  },
  HIGH: {
    level: "HIGH",
    pixelRatioCap: 2,
    shadows: true,
    shadowMapSize: 2048,
    drawDistance: 1200,
    antialias: true,
    environmentDetail: "HIGH",
    npcBudget: 30,
    trafficBudget: 15,
    textureQualityHint: "HIGH",
    postProcessingAllowed: true,
    lightPoolSize: 4,
    ambientOcclusion: "half",
    anisotropy: 8,
    vegetationDensity: 1,
    waterQuality: "full",
    cloudSteps: 2,
    minRenderScale: 0.75,
    pedestrianCount: 12,
    trafficCount: 9,
    volumetricLightSamples: 24,
    reflectionScale: 0.35,
    pcss: true,
    cloudMarchSteps: 24,
    particleBudget: 1500,
  },
  ULTRA: {
    level: "ULTRA",
    pixelRatioCap: 2,
    shadows: true,
    shadowMapSize: 4096,
    drawDistance: 2400,
    antialias: true,
    environmentDetail: "HIGH",
    npcBudget: 60,
    trafficBudget: 30,
    textureQualityHint: "HIGH",
    postProcessingAllowed: true,
    lightPoolSize: 6,
    ambientOcclusion: "full",
    anisotropy: 16,
    vegetationDensity: 1.4,
    waterQuality: "full",
    cloudSteps: 3,
    minRenderScale: 0.85,
    pedestrianCount: 16,
    trafficCount: 12,
    volumetricLightSamples: 40,
    reflectionScale: 0.5,
    pcss: true,
    cloudMarchSteps: 40,
    particleBudget: 3000,
  },
};

export interface DeviceHeuristics {
  deviceMemoryGB: number | null;
  hardwareConcurrency: number | null;
  isMobileUserAgent: boolean;
  viewportWidth: number;
  /** UNMASKED_RENDERER_WEBGL string when available. */
  gpuRenderer?: string | null;
}

const ORDER: QualityLevel[] = ["LOW", "MEDIUM", "HIGH", "ULTRA"];

/**
 * GPU class from the WebGL renderer string. CPU core counts say little
 * about fill rate: the baseline auto-selected HIGH on an 8-thread laptop
 * with Intel UHD 620 graphics and rendered at ~3 FPS.
 * Returns the *highest* preset the GPU should start at, or null if unknown.
 */
export function gpuQualityCeiling(renderer: string | null | undefined): QualityLevel | null {
  if (!renderer) return null;
  const r = renderer.toLowerCase();
  if (/swiftshader|llvmpipe|softpipe|software|microsoft basic render/.test(r)) return "LOW";
  if (/mali-[gt]?[0-9]|adreno.*[3-5][0-9]{2}|powervr|apple a[0-9]+ /.test(r)) return "LOW";
  // Measured on an Intel UHD 620 (docs/testing/PERFORMANCE_REPORT.md):
  // MEDIUM sustains only ~8–12 FPS at 1600×900 once turbo power limits
  // kick in, LOW sustains ~20–35 FPS. Pre-Xe Intel HD/UHD therefore
  // defaults to LOW; Iris Xe and newer stay at MEDIUM.
  if (/intel.*(hd|uhd) graphics|intel.*gma/.test(r)) return "LOW";
  if (/iris|adreno|apple gpu|radeon\(tm\) graphics|radeon vega/.test(r)) return "MEDIUM";
  if (/rtx [2-9]0[6-9]0|rtx [4-9]0[7-9]0|rx [6-9][7-9]00|apple m[2-9] (pro|max|ultra)/.test(r)) return "ULTRA";
  if (/rtx|gtx 1[0-9]{2}0|radeon rx|apple m[1-9]|arc a[0-9]/.test(r)) return "HIGH";
  return null;
}

/**
 * Pure function so it is unit-testable without a real browser/GPU.
 * Screen resolution alone never selects ULTRA — memory/core signals gate it.
 */
export function selectInitialQualityLevel(h: DeviceHeuristics): QualityLevel {
  const fromHeuristics = selectFromCpuMemory(h);
  const ceiling = gpuQualityCeiling(h.gpuRenderer);
  if (!ceiling) return fromHeuristics;
  return ORDER[Math.min(ORDER.indexOf(fromHeuristics), ORDER.indexOf(ceiling))];
}

function selectFromCpuMemory(h: DeviceHeuristics): QualityLevel {
  if (h.isMobileUserAgent) {
    if ((h.deviceMemoryGB ?? 4) <= 2 || h.viewportWidth < 480) return "LOW";
    return "MEDIUM";
  }

  const memory = h.deviceMemoryGB ?? 8;
  const cores = h.hardwareConcurrency ?? 4;

  if (memory <= 2 || cores <= 2) return "LOW";
  if (memory <= 4 || cores <= 4) return "MEDIUM";
  if (memory <= 8 || cores <= 8) return "HIGH";
  return "ULTRA";
}

const STORAGE_KEY = "portfolio.qualityOverride";

/**
 * Reads a manually-overridden quality level from localStorage. Returns
 * null if none was ever set or storage is unavailable (SSR, privacy mode).
 */
export function readPersistedQualityOverride(): QualityLevel | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === "LOW" || raw === "MEDIUM" || raw === "HIGH" || raw === "ULTRA") {
      return raw;
    }
    return null;
  } catch {
    return null;
  }
}

export function persistQualityOverride(level: QualityLevel): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, level);
  } catch {
    // storage may be unavailable (private browsing quota); non-fatal
  }
}

export function clearPersistedQualityOverride(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // non-fatal
  }
}
