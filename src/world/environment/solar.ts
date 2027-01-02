/**
 * Pure time-of-day model (unit-tested). World orientation: north = +Z,
 * east = −X, west = +X (right-handed, +Y up).
 *
 * Simplified mid-latitude day: solar noon at 12:30, sunrise ≈ 06:30,
 * sunset ≈ 18:30, peak elevation 64°. The moon is placed opposite the sun.
 */
export interface Vec3 { x: number; y: number; z: number }

export const SOLAR_NOON = 12.5;
export const MAX_ELEVATION = (64 * Math.PI) / 180;

export function sunElevation(hours: number): number {
  return MAX_ELEVATION * Math.cos((Math.PI * (hours - SOLAR_NOON)) / 12);
}

/** Unit vector toward the sun. */
export function sunDirection(hours: number): Vec3 {
  const elevation = sunElevation(hours);
  const azimuth = (Math.PI * (hours - SOLAR_NOON)) / 12; // from south toward west
  // Slight tilt so the noon sun is not exactly overhead the street grid.
  const az = azimuth * 0.92 + 0.12;
  return {
    x: Math.sin(az) * Math.cos(elevation),
    y: Math.sin(elevation),
    z: -Math.cos(az) * Math.cos(elevation),
  };
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** 0 by day, 1 at night; civil twilight blends between. */
export function nightFactor(hours: number): number {
  const deg = (sunElevation(hours) * 180) / Math.PI;
  return 1 - smoothstep(-8, 4, deg);
}

/** 1 near sunrise/sunset (warm low sun), 0 otherwise. */
export function goldenHourFactor(hours: number): number {
  const deg = (sunElevation(hours) * 180) / Math.PI;
  return smoothstep(-4, 3, deg) * (1 - smoothstep(6, 22, deg));
}

/** Approximate sunlight colour temperature through the atmosphere (linear RGB 0..1). */
export function sunColor(hours: number): Vec3 {
  const g = goldenHourFactor(hours);
  // ≈5800 K midday → ≈2800 K at the horizon.
  return {
    x: 1.0,
    y: 0.96 - 0.38 * g,
    z: 0.9 - 0.62 * g,
  };
}

/**
 * The Preetham `Sky` shader (three/examples Sky) scales sun radiance by
 * 1 - exp(-(cutoff - zenithAngle) / steepness), so the sky, and the IBL
 * baked from it, is ~2.3x brighter at noon than at mid-afternoon. This
 * returns the factor that brings the baked environment back to the
 * mid-afternoon level (sun elevation sin = 0.35) when the sun is higher;
 * lower suns keep their own (dimmer, warmer) sky, so it never exceeds 1.
 */
export function skyIrradianceScale(sunY: number): number {
  const cutoff = 1.6110731556870734;
  const steepness = 1.5;
  const term = (y: number) => Math.max(1e-4, 1 - Math.exp(-(cutoff - Math.acos(Math.min(1, Math.max(-1, y)))) / steepness));
  return Math.min(1, term(0.35) / term(sunY));
}
