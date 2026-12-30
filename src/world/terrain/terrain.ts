import { CITY_SIDEWALKS } from "@/world/city/cityLayout";

/**
 * Pure terrain model shared by the renderer (Terrain.tsx displaces its
 * mesh with it), the player (ground following: kerbs, beach slope) and
 * the ocean shader (water depth → colour and shoreline foam, mirrored in
 * GLSL by `seabedY`).
 *
 * Layout: the street grid sits on a flat plateau; to the north (+Z) a sand
 * beach slopes into the sea; beyond the plateau's other edges rolling,
 * forested hills rise into mountains on the horizon.
 */
export const WATER_LEVEL = -0.35;
/** z where the plateau starts sloping down to the beach. */
export const BEACH_START_Z = 110;
/** Beach slope (m drop per m) and where it steepens into the seabed. */
export const BEACH_SLOPE = 0.06;
export const SHELF_Z = 132;
/** Walkable limit: ankle-deep water. */
export const SEA_WALL_Z = 121;
export const PLATEAU_HALF_X = 150;
export const PLATEAU_MIN_Z = -150;
export const KERB_HEIGHT = 0.12;

/** Seabed / beach height as a function of z only (mirrored in the ocean shader). */
export function seabedY(z: number): number {
  if (z <= BEACH_START_Z) return 0;
  if (z <= SHELF_Z) return -(z - BEACH_START_Z) * BEACH_SLOPE;
  return -(SHELF_Z - BEACH_START_Z) * BEACH_SLOPE - (z - SHELF_Z) * 0.16;
}

function hash(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function valueNoise(x: number, z: number): number {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm(x: number, z: number, octaves = 5): number {
  let sum = 0, amp = 0.5, freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(x * freq, z * freq);
    freq *= 2.02;
    amp *= 0.5;
  }
  return sum;
}

/** Distance (m) outside the flat city plateau, ignoring the beach side. */
export function distanceOutsidePlateau(x: number, z: number): number {
  const dx = Math.max(0, Math.abs(x) - PLATEAU_HALF_X);
  const dz = Math.max(0, PLATEAU_MIN_Z - z);
  return Math.hypot(dx, dz);
}

/** Natural terrain height (no kerbs). */
export function terrainHeight(x: number, z: number): number {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return 0;
  const outside = distanceOutsidePlateau(x, z);
  const beach = seabedY(z);
  if (outside <= 0) return beach;
  const t = Math.min(1, outside / 70);
  const rise = t * t * (3 - 2 * t);
  const hills = rise * (6 + 34 * fbm(x * 0.006, z * 0.006, 5));
  const far = Math.max(0, outside - 260);
  const mountains = far > 0 ? Math.min(1, far / 260) * (70 + 120 * fbm(x * 0.0022 + 4.1, z * 0.0022 - 1.7, 4)) : 0;
  // Hills meet the coast: keep the shoreline at sea level beyond the beach.
  const coastBlend = z > BEACH_START_Z ? Math.max(0, 1 - (z - BEACH_START_Z) / 60) : 1;
  return beach + (hills + mountains) * coastBlend;
}

/** Walkable ground height: terrain plus raised kerbs/sidewalks. */
export function groundHeightAt(x: number, z: number): number {
  const base = terrainHeight(x, z);
  for (const s of CITY_SIDEWALKS) {
    if (x >= s.minX && x <= s.maxX && z >= s.minZ && z <= s.maxZ) return base + KERB_HEIGHT;
  }
  return base;
}

/** Splat weights for terrain shading: sand near the coast, rock on steep/high ground. */
export function terrainSplat(x: number, z: number, height: number, slope: number): { sand: number; rock: number } {
  const sand = z > BEACH_START_Z - 4 ? Math.min(1, (z - (BEACH_START_Z - 4)) / 6) * (height < 2 ? 1 : 0) : 0;
  const rock = Math.min(1, Math.max(0, (slope - 0.45) * 2.2) + Math.max(0, (height - 55) / 40));
  return { sand, rock };
}
