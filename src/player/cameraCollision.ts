import { toBoxLocal, type CollisionWall } from "@/world/office/collision";

/**
 * Raycast the camera's planar path against active wall AABBs expanded by
 * camera radius (Minkowski sum). A slab intersection avoids per-frame
 * stepping/allocations and prevents the lens from clipping through walls.
 * Returns a safe travel fraction within [0, 1].
 *
 * When both points carry a height (y), a wall with a `height` blocks only
 * if the ray is below its top somewhere inside the wall's footprint: the
 * boom passes over parked cars, traffic and furniture. Before this, a low
 * obstacle behind the player pulled the lens to 5 % of the boom, inside the
 * car body or the player's head, which made them vanish (backface culling).
 * Without heights (the vehicle sweep) every wall blocks, as before.
 */
export function safeCameraFraction(
  from: { x: number; z: number; y?: number },
  to: { x: number; z: number; y?: number },
  walls: readonly CollisionWall[],
  radius = 0.18,
): number {
  const dx = to.x - from.x, dz = to.z - from.z;
  const length = Math.hypot(dx, dz);
  if (!Number.isFinite(length) || length < 1e-8 || !Number.isFinite(radius) || radius < 0) return 1;
  let limit = 1;
  for (const wall of walls) {
    if (!wall.active) continue;
    const b = wall.bounds;
    let minX = b.minX - radius, maxX = b.maxX + radius;
    let minZ = b.minZ - radius, maxZ = b.maxZ + radius;
    let fx = from.x, fz = from.z, rx = dx, rz = dz;
    const o = wall.oriented;
    if (o) {
      // Slab test in the box's frame (a rigid transform keeps the ray parameter).
      const f = toBoxLocal(o, from.x, from.z), t = toBoxLocal(o, to.x, to.z);
      fx = f.x; fz = f.z; rx = t.x - f.x; rz = t.z - f.z;
      minX = -o.halfX - radius; maxX = o.halfX + radius;
      minZ = -o.halfZ - radius; maxZ = o.halfZ + radius;
    }
    // The camera's focal point can touch a wall; do not let a wall behind
    // the character collapse the entire boom to zero length.
    if (fx >= minX && fx <= maxX && fz >= minZ && fz <= maxZ) continue;
    let entry = 0, exit = 1;
    if (Math.abs(rx) < 1e-9) {
      if (fx < minX || fx > maxX) continue;
    } else {
      const a = (minX - fx) / rx, c = (maxX - fx) / rx;
      entry = Math.max(entry, Math.min(a, c));
      exit = Math.min(exit, Math.max(a, c));
    }
    if (Math.abs(rz) < 1e-9) {
      if (fz < minZ || fz > maxZ) continue;
    } else {
      const a = (minZ - fz) / rz, c = (maxZ - fz) / rz;
      entry = Math.max(entry, Math.min(a, c));
      exit = Math.min(exit, Math.max(a, c));
    }
    if (entry <= exit && exit >= 0 && entry <= 1) {
      if (wall.height !== undefined && typeof from.y === "number" && typeof to.y === "number") {
        if (wall.height <= 0) continue;
        // The ray's height is linear in t: its lowest point over the footprint is at an end.
        const t0 = Math.max(0, entry), t1 = Math.min(1, exit);
        const low = Math.min(from.y + (to.y - from.y) * t0, from.y + (to.y - from.y) * t1);
        if (low > wall.height + radius) continue;
      }
      limit = Math.min(limit, Math.max(0, entry - 0.12 / length));
    }
  }
  return limit;
}

/** Yaw offsets tried by {@link clearestBoomYaw}, nearest first. */
const YAW_CANDIDATES = [0, -0.45, 0.45, -0.9, 0.9, -1.35, 1.35, -1.8, 1.8, -2.4, 2.4, Math.PI];

/**
 * The yaw nearest to `yaw` whose boom (from `pivot`, at `pitch`, `distance`
 * long) is clear of the walls, or failing that the one with the longest safe
 * boom. Used when the player steps out of a vehicle: the camera then swings
 * to the open side instead of being pulled into the player's shoulder by the
 * car body beside them (measured: 0.8–1.2 m booms, player off screen).
 * `forward(yaw) = (sin yaw, cos yaw)`; the boom points the other way.
 * `shoulder` is the rig's over-the-shoulder offset (to camera-right), which
 * moves the lens sideways and must be part of the test (measured: a yaw
 * clear without it left the SUV's roof 0.2 m into the boom).
 */
export function clearestBoomYaw(
  pivot: { x: number; y: number; z: number },
  yaw: number,
  pitch: number,
  distance: number,
  walls: readonly CollisionWall[],
  shoulder = 0,
): number {
  let best = yaw, bestSafe = -1;
  const horizontal = distance * Math.cos(pitch);
  const y = pivot.y + distance * Math.sin(pitch);
  for (const offset of YAW_CANDIDATES) {
    const candidate = yaw + offset;
    // right(yaw) = (−cos yaw, sin yaw)
    const to = {
      x: pivot.x - Math.cos(candidate) * shoulder - Math.sin(candidate) * horizontal,
      y,
      z: pivot.z + Math.sin(candidate) * shoulder - Math.cos(candidate) * horizontal,
    };
    const safe = safeCameraFraction(pivot, to, walls);
    if (safe >= 0.98) return candidate;
    if (safe > bestSafe + 0.02) { bestSafe = safe; best = candidate; }
  }
  return best;
}
