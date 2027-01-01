import { PLAYER_RADIUS } from "@/player/PlayerConfig";
import { isPointBlocked, type CollisionWall } from "@/world/office/collision";

/** A standing spot (door side, exit point) the player's capsule fits into. */
export function isSeatClear(p: { x: number; z: number }, walls: readonly CollisionWall[]): boolean {
  return !isPointBlocked({ x: p.x, z: p.z }, PLAYER_RADIUS, walls as CollisionWall[]);
}
