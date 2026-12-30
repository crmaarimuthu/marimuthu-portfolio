export interface CapabilityResult {
  webgl: boolean;
  webgl2: boolean;
  webgpu: boolean;
  touch: boolean;
  coarsePointer: boolean;
  devicePixelRatio: number;
  screenWidth: number;
  screenHeight: number;
  prefersReducedMotion: boolean;
  deviceMemoryGB: number | null;
  hardwareConcurrency: number | null;
  /** WEBGL_debug_renderer_info string (GPU model), or null if masked. */
  gpuRenderer: string | null;
  /** Minimum bar for the 3D experience: WebGL2 must be available. */
  supported: boolean;
  reason: string | null;
}

/**
 * Probes browser/device capability. Must only run client-side. User-agent
 * string is never used as the sole signal — every field here is a direct
 * feature/API probe.
 */
export function detectCapability(): CapabilityResult {
  if (typeof document === "undefined" || typeof window === "undefined") {
    return emptyResult("no-window");
  }

  // A canvas can only ever bind to one context type for its lifetime —
  // once getContext("webgl") succeeds on a canvas, a later
  // getContext("webgl2") call on that *same* canvas always returns null,
  // even when WebGL2 is fully supported. Each probe therefore needs its
  // own canvas, or the webgl check silently poisons the webgl2 check.
  let webgl = false;
  let webgl2 = false;
  let gpuRenderer: string | null = null;
  try {
    const gl2 = document.createElement("canvas").getContext("webgl2");
    webgl2 = !!gl2;
    if (gl2) {
      const ext = gl2.getExtension("WEBGL_debug_renderer_info");
      const value = ext ? gl2.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null;
      gpuRenderer = typeof value === "string" ? value : null;
      gl2.getExtension("WEBGL_lose_context")?.loseContext();
    }
  } catch {
    // context creation can throw on some locked-down browsers; treat as unsupported
  }
  try {
    webgl = !!document.createElement("canvas").getContext("webgl");
  } catch {
    // context creation can throw on some locked-down browsers; treat as unsupported
  }

  const webgpu = typeof navigator !== "undefined" && "gpu" in navigator;

  const touch =
    "ontouchstart" in window || (navigator.maxTouchPoints ?? 0) > 0;

  const coarsePointer =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches;

  const prefersReducedMotion =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const nav = navigator as Navigator & { deviceMemory?: number };

  return {
    webgl,
    webgl2,
    webgpu,
    touch,
    coarsePointer,
    devicePixelRatio: window.devicePixelRatio || 1,
    screenWidth: window.screen?.width ?? window.innerWidth,
    screenHeight: window.screen?.height ?? window.innerHeight,
    prefersReducedMotion,
    deviceMemoryGB: typeof nav.deviceMemory === "number" ? nav.deviceMemory : null,
    hardwareConcurrency:
      typeof navigator.hardwareConcurrency === "number" ? navigator.hardwareConcurrency : null,
    gpuRenderer,
    supported: webgl2,
    reason: webgl2 ? null : "no-webgl2-context",
  };
}

function emptyResult(reason: string): CapabilityResult {
  return {
    webgl: false,
    webgl2: false,
    webgpu: false,
    touch: false,
    coarsePointer: false,
    devicePixelRatio: 1,
    screenWidth: 0,
    screenHeight: 0,
    prefersReducedMotion: false,
    deviceMemoryGB: null,
    hardwareConcurrency: null,
    gpuRenderer: null,
    supported: false,
    reason,
  };
}
