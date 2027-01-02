import { CITY_CROSSWALKS, CITY_ROADS } from "./cityLayout";

export interface MarkingQuad { x: number; z: number; w: number; d: number; yellow?: boolean }

/** Pure: every lane dash, edge line, stop line and zebra stripe as quads. */
export function buildRoadMarkings(): MarkingQuad[] {
  const quads: MarkingQuad[] = [];
  const inIntersection = (x: number, z: number) =>
    CITY_ROADS.filter((r) => r.bounds.minX - 0.5 <= x && x <= r.bounds.maxX + 0.5 && r.bounds.minZ - 0.5 <= z && z <= r.bounds.maxZ + 0.5).length > 1;
  for (const road of CITY_ROADS) {
    const b = road.bounds;
    const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
    if (road.axis === "x") {
      for (let x = b.minX + 2; x < b.maxX - 2; x += 6) {
        if (!inIntersection(x + 1.5, cz)) quads.push({ x: x + 1.5, z: cz, w: 3, d: 0.15, yellow: true });
      }
      for (const ez of [b.minZ + 0.35, b.maxZ - 0.35]) {
        for (let x = b.minX; x < b.maxX; x += 4) {
          if (!inIntersection(x + 2, ez)) quads.push({ x: x + 2, z: ez, w: 4, d: 0.12 });
        }
      }
    } else {
      for (let z = b.minZ + 2; z < b.maxZ - 2; z += 6) {
        if (!inIntersection(cx, z + 1.5)) quads.push({ x: cx, z: z + 1.5, w: 0.15, d: 3, yellow: true });
      }
      for (const ex of [b.minX + 0.35, b.maxX - 0.35]) {
        for (let z = b.minZ; z < b.maxZ; z += 4) {
          if (!inIntersection(ex, z + 2)) quads.push({ x: ex, z: z + 2, w: 0.12, d: 4 });
        }
      }
    }
  }
  for (const c of CITY_CROSSWALKS) {
    for (let i = 0; i < 7; i++) {
      const o = (i - 3) * 0.8;
      quads.push(c.axis === "z" ? { x: c.x + o, z: c.z, w: 0.45, d: 6.4 } : { x: c.x, z: c.z + o, w: 6.4, d: 0.45 });
    }
    // Stop lines on both approaches.
    if (c.axis === "z") {
      quads.push({ x: c.x - 3.6, z: c.z - 2, w: 0.35, d: 3.6 }, { x: c.x + 3.6, z: c.z + 2, w: 0.35, d: 3.6 });
    } else {
      quads.push({ x: c.x + 2, z: c.z - 3.6, w: 3.6, d: 0.35 }, { x: c.x - 2, z: c.z + 3.6, w: 3.6, d: 0.35 });
    }
  }
  return quads;
}
