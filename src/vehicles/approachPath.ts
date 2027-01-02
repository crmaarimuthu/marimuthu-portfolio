/**
 * The walk from where the player pressed E to the driver's door.
 *
 * With reach measured to the body (vehicleReach.ts) the player can start
 * at the tailgate or the far side; a straight line to the door would walk
 * through the vehicle. The path goes round one or two corners of the body,
 * whichever route is shortest and clear.
 */
import { toVehicleLocal, type VehicleFootprint } from "./vehicleReach";

export interface PathPoint { x: number; z: number }

/** Clearance (m) kept from the body at the corners. */
export const APPROACH_CORNER_MARGIN = 0.45;

/** Does the segment a→b (vehicle-local) cross the rectangle |x| < hw, |z| < hl? Liang–Barsky clip. */
function segmentHitsRect(a: PathPoint, b: PathPoint, hw: number, hl: number): boolean {
  let t0 = 0, t1 = 1;
  const dx = b.x - a.x, dz = b.z - a.z;
  const clip = (p: number, q: number) => {
    if (Math.abs(p) < 1e-12) return q >= 0;
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
    else { if (r < t0) return false; if (r < t1) t1 = r; }
    return true;
  };
  return clip(-dx, a.x + hw) && clip(dx, hw - a.x) && clip(-dz, a.z + hl) && clip(dz, hl - a.z) && t1 - t0 > 1e-9;
}

function pathLength(points: readonly PathPoint[]): number {
  let d = 0;
  for (let i = 1; i < points.length; i++) d += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
  return d;
}

/**
 * World-space walk from `from` to `to` around the vehicle body. The body is
 * tested slightly shrunk (so a point on the flank, like the door mount, is
 * not "inside") and rounded with {@link APPROACH_CORNER_MARGIN}.
 */
export function approachPath(from: PathPoint, to: PathPoint, v: VehicleFootprint, margin = APPROACH_CORNER_MARGIN): PathPoint[] {
  const a = toVehicleLocal(from.x, from.z, v);
  const b = toVehicleLocal(to.x, to.z, v);
  const hw = Math.max(0, v.halfWidth - 0.05), hl = Math.max(0, v.halfLength - 0.05);
  if (!segmentHitsRect(a, b, hw, hl)) return [from, to];
  const w = v.halfWidth + margin, l = v.halfLength + margin;
  const FL = { x: w, z: l }, BL = { x: w, z: -l }, FR = { x: -w, z: l }, BR = { x: -w, z: -l };
  const routes: PathPoint[][] = [[FL], [BL], [FR], [BR], [FR, FL], [FL, FR], [BR, BL], [BL, BR], [FL, BL], [BL, FL], [FR, BR], [BR, FR]];
  let best: PathPoint[] | null = null, bestLen = Infinity;
  for (const corners of routes) {
    const local = [a, ...corners, b];
    let clear = true;
    for (let i = 1; i < local.length && clear; i++) clear = !segmentHitsRect(local[i - 1], local[i], hw, hl);
    if (!clear) continue;
    const len = pathLength(local);
    if (len < bestLen) { bestLen = len; best = corners; }
  }
  if (!best) return [from, to];
  const c = Math.cos(v.heading), s = Math.sin(v.heading);
  const world = best.map((p) => ({ x: v.x + p.x * c + p.z * s, z: v.z - p.x * s + p.z * c }));
  return [from, ...world, to];
}

export { pathLength as approachPathLength };

/** Point and walking direction at fraction `p` (0..1) of the path's length. */
export function pointAlongPath(points: readonly PathPoint[], p: number): { x: number; z: number; heading: number } {
  const total = pathLength(points);
  const last = points[points.length - 1];
  if (points.length < 2 || total < 1e-6) return { x: last.x, z: last.z, heading: 0 };
  let remaining = Math.min(1, Math.max(0, p)) * total;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const seg = Math.hypot(b.x - a.x, b.z - a.z);
    if (remaining <= seg || i === points.length - 1) {
      const k = seg > 1e-9 ? Math.min(1, remaining / seg) : 1;
      return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, heading: Math.atan2(b.x - a.x, b.z - a.z) };
    }
    remaining -= seg;
  }
  return { x: last.x, z: last.z, heading: 0 };
}
