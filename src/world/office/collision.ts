import type { AABB2D } from "./officeLayout";

export interface CollisionWall {
  id: string;
  bounds: AABB2D;
  /** False while this wall segment should not block movement (e.g. an open door gap). */
  active: boolean;
  /**
   * Top of the obstacle above the ground, metres. Omitted: full height.
   * Movement ignores it; the camera boom passes over anything lower than
   * the lens ray (a car, a bench, a table). 0 marks an invisible,
   * movement-only wall (the sea limit) that the camera never hits.
   */
  height?: number;
  /**
   * Optional orientation. The obstacle is then the box of half-extents
   * (halfX, halfZ) around (cx, cz) whose local +z axis is world
   * (sin angle, cos angle), i.e. a vehicle at heading `angle`; `bounds`
   * must enclose it and serves as the broad phase. A parked car turned 30°
   * used to be the axis-aligned box around it, 0.8 m wider than the body on
   * each side, so nobody could stand at its doors.
   */
  oriented?: OrientedBox;
}

export interface OrientedBox {
  cx: number;
  cz: number;
  halfX: number;
  halfZ: number;
  angle: number;
}

/** World offset from the box centre → box-local (x along side, z along forward). */
export function toBoxLocal(box: OrientedBox, x: number, z: number): PlanarPoint {
  const dx = x - box.cx, dz = z - box.cz;
  const c = Math.cos(box.angle), s = Math.sin(box.angle);
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}

/** Box-local point → world. */
export function fromBoxLocal(box: OrientedBox, x: number, z: number): PlanarPoint {
  const c = Math.cos(box.angle), s = Math.sin(box.angle);
  return { x: box.cx + x * c + z * s, z: box.cz - x * s + z * c };
}

/** Set a wall to the oriented box (bounds = its enclosing AABB). */
export function setOrientedWall(wall: CollisionWall, cx: number, cz: number, halfX: number, halfZ: number, angle: number): void {
  const o = wall.oriented ?? (wall.oriented = { cx, cz, halfX, halfZ, angle });
  o.cx = cx; o.cz = cz; o.halfX = halfX; o.halfZ = halfZ; o.angle = angle;
  const s = Math.abs(Math.sin(angle)), c = Math.abs(Math.cos(angle));
  const hx = c * halfX + s * halfZ, hz = s * halfX + c * halfZ;
  wall.bounds.minX = cx - hx; wall.bounds.maxX = cx + hx;
  wall.bounds.minZ = cz - hz; wall.bounds.maxZ = cz + hz;
}

export interface PlanarPoint {
  x: number;
  z: number;
}

/**
 * Simplified circle-vs-AABB collision: treats the player as a circle of
 * `radius` and pushes it out of any overlapping active wall along the
 * axis of least penetration. This intentionally trades full mesh
 * collision for a cheap, predictable, and easily unit-tested resolver —
 * see docs/OFFICE_WORLD.md "Known limitations".
 */
export function resolveWallCollisions(
  point: PlanarPoint,
  radius: number,
  walls: CollisionWall[],
): PlanarPoint {
  let { x, z } = point;

  for (const wall of walls) {
    if (!wall.active) continue;
    const b = wall.bounds;
    if (x < b.minX - radius || x > b.maxX + radius || z < b.minZ - radius || z > b.maxZ + radius) continue;
    const o = wall.oriented;
    if (o) {
      const local = toBoxLocal(o, x, z);
      const out = pushOutOfBox(local.x, local.z, radius, -o.halfX, o.halfX, -o.halfZ, o.halfZ);
      if (out) { const w = fromBoxLocal(o, out.x, out.z); x = w.x; z = w.z; }
      continue;
    }
    const out = pushOutOfBox(x, z, radius, b.minX, b.maxX, b.minZ, b.maxZ);
    if (out) { x = out.x; z = out.z; }
  }

  return { x, z };
}

function pushOutOfBox(x: number, z: number, radius: number, minX: number, maxX: number, minZ: number, maxZ: number): PlanarPoint | null {
  const closestX = clamp(x, minX, maxX);
  const closestZ = clamp(z, minZ, maxZ);
  const dx = x - closestX;
  const dz = z - closestZ;
  const distanceSq = dx * dx + dz * dz;

  if (distanceSq >= radius * radius) return null;

  if (distanceSq > 1e-8) {
    const distance = Math.sqrt(distanceSq);
    const push = radius - distance;
    x += (dx / distance) * push;
    z += (dz / distance) * push;
  } else {
    // Center is exactly on the boundary/inside; push out along the
    // shallowest axis to avoid a zero-length normal.
    const penetrationX = Math.min(x - minX, maxX - x);
    const penetrationZ = Math.min(z - minZ, maxZ - z);
    if (penetrationX < penetrationZ) {
      x = x - minX < maxX - x ? minX - radius : maxX + radius;
    } else {
      z = z - minZ < maxZ - z ? minZ - radius : maxZ + radius;
    }
  }
  return { x, z };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** True if a point overlaps any active wall within `radius` (used to reject standing up into a wall/desk). */
export function isPointBlocked(point: PlanarPoint, radius: number, walls: CollisionWall[]): boolean {
  const resolved = resolveWallCollisions(point, radius, walls);
  const dx = resolved.x - point.x;
  const dz = resolved.z - point.z;
  return Math.hypot(dx, dz) > 1e-6;
}
