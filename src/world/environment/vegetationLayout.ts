import { CITY_TREES } from "@/world/city/cityLayout";
import { BEACH_START_Z, SEA_WALL_Z, distanceOutsidePlateau, fbm, terrainHeight } from "@/world/terrain/terrain";

/**
 * Pure placement of every tree in the world (unit-tested): street trees
 * from cityLayout, palms along the beach and a forest scattered over the
 * hills, thinned by quality density. Deterministic (no Math.random) so
 * every visit, screenshot and test sees the same world.
 */
export type TreeSpecies = "broadleaf" | "conifer" | "palm";

export interface TreeInstance {
  species: TreeSpecies;
  x: number;
  y: number;
  z: number;
  scale: number;
  yaw: number;
}

function rand(i: number, salt: number): number {
  const s = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

export function buildTreeInstances(density: number, forestRadius = 520): TreeInstance[] {
  const out: TreeInstance[] = [];
  CITY_TREES.forEach((t, i) => {
    out.push({ species: "broadleaf", x: t.x, y: terrainHeight(t.x, t.z), z: t.z, scale: 0.9 + t.scale * 0.25, yaw: rand(i, 1) * Math.PI * 2 });
  });
  // Beach palms: one row behind the shoreline, clear of the walkable properties' fronts.
  let k = 0;
  for (let x = -138; x <= 138; x += 11) {
    k++;
    if (rand(k, 2) > 0.55 + 0.4 * Math.min(1, density)) continue;
    const z = BEACH_START_Z + 1.5 + rand(k, 3) * (SEA_WALL_Z - BEACH_START_Z - 4);
    const px = x + (rand(k, 4) - 0.5) * 6;
    out.push({ species: "palm", x: px, y: terrainHeight(px, z), z, scale: 0.85 + rand(k, 5) * 0.4, yaw: rand(k, 6) * Math.PI * 2 });
  }
  // Forest: jittered grid over the hills, clustered by low-frequency noise.
  const spacing = 13 / Math.sqrt(Math.max(0.1, density));
  let n = 0;
  for (let gx = -forestRadius; gx <= forestRadius; gx += spacing) {
    for (let gz = -forestRadius; gz <= BEACH_START_Z + 40; gz += spacing) {
      n++;
      const x = gx + (rand(n, 7) - 0.5) * spacing * 0.9;
      const z = gz + (rand(n, 8) - 0.5) * spacing * 0.9;
      const outside = distanceOutsidePlateau(x, z);
      if (outside < 14) continue;
      if (z > BEACH_START_Z - 6) continue;
      const cluster = fbm(x * 0.012 + 11, z * 0.012 - 7, 3);
      if (cluster < 0.42) continue;
      const y = terrainHeight(x, z);
      if (y > 150) continue;
      const species: TreeSpecies = y > 32 || rand(n, 9) < 0.35 ? "conifer" : "broadleaf";
      out.push({ species, x, y, z, scale: 0.8 + rand(n, 10) * 0.7, yaw: rand(n, 11) * Math.PI * 2 });
    }
  }
  return out;
}
