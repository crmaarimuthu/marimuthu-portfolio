/**
 * Which parked vehicle the player can get into.
 *
 * Reach is measured to the vehicle's body footprint (an oriented rectangle),
 * not to its centre. A centre radius can't serve a 1 m-wide bike and a
 * 6.6 m delivery truck at once: standing at the truck's door or tailgate is
 * more than 3.2 m from its centre, while a bike parked a metre away from a
 * car wins the "nearest centre" test even when the player is at the car's
 * door (both seen in the 20-cycle live audit, docs/audit/LIVE_GAMEPLAY_AUDIT.md).
 */

/** Distance (m) from the body footprint within which E gets in. */
export const VEHICLE_ENTER_REACH = 2.0;

export interface VehicleFootprint {
  id: string;
  x: number;
  z: number;
  /** Vehicle heading: forward is (sin h, cos h). */
  heading: number;
  /** Half the body width (local X) and half the length (local Z), metres. */
  halfWidth: number;
  halfLength: number;
}

/** Vehicle-local (x = left, z = forward) coordinates of a world point. */
export function toVehicleLocal(px: number, pz: number, v: Pick<VehicleFootprint, "x" | "z" | "heading">): { x: number; z: number } {
  const dx = px - v.x, dz = pz - v.z;
  const c = Math.cos(v.heading), s = Math.sin(v.heading);
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}

/** Shortest distance (m) from a point to the footprint; 0 inside it. */
export function footprintDistance(px: number, pz: number, v: VehicleFootprint): number {
  const l = toVehicleLocal(px, pz, v);
  const ex = Math.max(0, Math.abs(l.x) - v.halfWidth);
  const ez = Math.max(0, Math.abs(l.z) - v.halfLength);
  return Math.hypot(ex, ez);
}

/**
 * The vehicle whose body is closest to the player, if it is within reach.
 * Ties (the player touching two bodies) go to the nearer centre.
 */
export function pickEnterableVehicle(
  px: number,
  pz: number,
  vehicles: readonly VehicleFootprint[],
  reach = VEHICLE_ENTER_REACH,
): { id: string; distance: number } | null {
  let best: { id: string; distance: number; centre: number } | null = null;
  for (const v of vehicles) {
    const distance = footprintDistance(px, pz, v);
    if (distance > reach) continue;
    const centre = Math.hypot(px - v.x, pz - v.z);
    if (!best || distance < best.distance - 1e-6 || (Math.abs(distance - best.distance) <= 1e-6 && centre < best.centre)) {
      best = { id: v.id, distance, centre };
    }
  }
  return best ? { id: best.id, distance: best.distance } : null;
}
