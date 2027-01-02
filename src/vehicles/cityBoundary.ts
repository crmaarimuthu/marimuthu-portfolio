import type { AABB2D } from "@/world/office/officeLayout";
import { applyContactResponse, type VehicleState } from "./vehiclePhysics";

/**
 * Half-extents along world X and Z of a vehicle body rotated by `heading`
 * (forward = (sin h, cos h)).
 */
export function bodyExtents(heading: number, halfWidth: number, halfLength: number): { x: number; z: number } {
  const s = Math.abs(Math.sin(heading)), c = Math.abs(Math.cos(heading));
  return { x: s * halfLength + c * halfWidth, z: c * halfLength + s * halfWidth };
}

/**
 * Keep a driven vehicle's whole body inside the city bounds, and treat the
 * edge as a wall: the velocity into it is taken away. Clamping only the
 * position (the old behaviour) left a truck pinned at the edge reporting
 * 17 m/s for minutes, so it could not be stopped and left.
 */
export function keepInsideBounds(state: VehicleState, bounds: AABB2D, halfWidth: number, halfLength: number): VehicleState {
  const e = bodyExtents(state.heading, halfWidth, halfLength);
  const x = clampRange(state.x, bounds.minX + e.x, bounds.maxX - e.x);
  const z = clampRange(state.z, bounds.minZ + e.z, bounds.maxZ - e.z);
  const nx = x - state.x, nz = z - state.z;
  if (nx === 0 && nz === 0) return state;
  // The push back inside is the contact normal.
  return applyContactResponse({ ...state, x, z }, nx, nz);
}

function clampRange(v: number, lo: number, hi: number): number {
  if (lo > hi) return (lo + hi) / 2;
  return v < lo ? lo : v > hi ? hi : v;
}
