import { PLAYER_RADIUS } from "@/player/PlayerConfig";
import type { PlayerTransform } from "@/player/playerMovement";
import type { AABB2D } from "@/world/office/officeLayout";
import { isPointBlocked, setOrientedWall, type CollisionWall } from "@/world/office/collision";

/** A standing spot (door side, exit point) the player's capsule fits into. */
export function isSeatClear(p: { x: number; z: number }, walls: readonly CollisionWall[]): boolean {
  return !isPointBlocked({ x: p.x, z: p.z }, PLAYER_RADIUS, walls as CollisionWall[]);
}

/** The driven vehicle's pose and body, in vehicle space (+X left, +Z forward). */
export interface ExitBody {
  x: number;
  z: number;
  heading: number;
  halfWidth: number;
  halfLength: number;
  /** Measured mount (door) point, vehicle space. */
  mount: readonly [number, number, number];
}

/** Clearance between the body and a spot in front of or behind it. */
const END_CLEARANCE = 0.3;

/**
 * Where the player may stand after getting out, in order of preference:
 * beside the driver's door (left-hand drive), the same spot on the other
 * side, a step further out, beside the rear and the front of the body,
 * then behind and in front of it. The end spots are placed past the
 * body's real length: the old fixed 3.4 m / 3.6 m fell inside a 6.65 m
 * truck, so next to a wall or the city edge no spot was left at all.
 */
export function exitCandidates(body: ExitBody): PlayerTransform[] {
  const c = Math.cos(body.heading), sn = Math.sin(body.heading);
  const at = (lx: number, lz: number): PlayerTransform => ({ x: body.x + lx * c + lz * sn, z: body.z - lx * sn + lz * c, heading: body.heading });
  const side = Math.max(1.2, body.mount[0], body.halfWidth + PLAYER_RADIUS + 0.05);
  const door = body.mount[2];
  const rear = -body.halfLength * 0.6, front = body.halfLength * 0.6;
  const end = body.halfLength + PLAYER_RADIUS + END_CLEARANCE;
  return [
    at(side, door), at(-side, door),
    at(side + 0.6, door), at(-side - 0.6, door),
    at(side, door - 1.2), at(-side, door - 1.2),
    at(side, rear), at(-side, rear),
    at(side, front), at(-side, front),
    at(0, -Math.max(3.4, end)), at(0, Math.max(3.6, end)),
  ];
}

/**
 * The first exit candidate inside the bounds and clear of every wall and
 * of the vehicle's own body (inactive while driven, back on exit), or
 * null when the vehicle is boxed in.
 */
export function findExitSpot(body: ExitBody, walls: readonly CollisionWall[], bounds: AABB2D): PlayerTransform | null {
  const own: CollisionWall = { id: "exit-own", active: true, bounds: { minX: 0, maxX: 0, minZ: 0, maxZ: 0 } };
  setOrientedWall(own, body.x, body.z, body.halfWidth, body.halfLength, body.heading);
  const all = [...walls, own];
  for (const p of exitCandidates(body)) {
    const inside = p.x >= bounds.minX + PLAYER_RADIUS && p.x <= bounds.maxX - PLAYER_RADIUS && p.z >= bounds.minZ + PLAYER_RADIUS && p.z <= bounds.maxZ - PLAYER_RADIUS;
    if (inside && !isPointBlocked({ x: p.x, z: p.z }, PLAYER_RADIUS, all)) return p;
  }
  return null;
}
