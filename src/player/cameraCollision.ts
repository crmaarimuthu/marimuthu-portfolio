import type { CollisionWall } from "@/world/office/collision";

/**
 * Raycast the camera's planar path against active wall AABBs expanded by
 * camera radius (Minkowski sum). A slab intersection avoids per-frame
 * stepping/allocations and prevents the lens from clipping through walls.
 * Returns a safe travel fraction within [0, 1].
 */
export function safeCameraFraction(
  from: { x: number; z: number },
  to: { x: number; z: number },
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
    const minX = b.minX - radius, maxX = b.maxX + radius;
    const minZ = b.minZ - radius, maxZ = b.maxZ + radius;
    // The camera's focal point can touch a wall; do not let a wall behind
    // the character collapse the entire boom to zero length.
    if (from.x >= minX && from.x <= maxX && from.z >= minZ && from.z <= maxZ) continue;
    let entry = 0, exit = 1;
    if (Math.abs(dx) < 1e-9) {
      if (from.x < minX || from.x > maxX) continue;
    } else {
      const a = (minX - from.x) / dx, c = (maxX - from.x) / dx;
      entry = Math.max(entry, Math.min(a, c));
      exit = Math.min(exit, Math.max(a, c));
    }
    if (Math.abs(dz) < 1e-9) {
      if (from.z < minZ || from.z > maxZ) continue;
    } else {
      const a = (minZ - from.z) / dz, c = (maxZ - from.z) / dz;
      entry = Math.max(entry, Math.min(a, c));
      exit = Math.min(exit, Math.max(a, c));
    }
    if (entry <= exit && exit >= 0 && entry <= 1) {
      limit = Math.min(limit, Math.max(0, entry - 0.12 / length));
    }
  }
  return limit;
}
