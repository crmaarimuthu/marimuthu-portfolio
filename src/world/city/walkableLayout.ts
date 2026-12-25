import type { CollisionWall } from "@/world/office/collision";

export type PropertyKind = "home" | "cafe" | "studio";
export interface WalkableProperty {
  id: string;
  kind: PropertyKind;
  x: number;
  z: number;
  accent: string;
}

/** World metres: unoccupied plots beyond the existing northern skyline. */
export const WALKABLE_PROPERTIES: WalkableProperty[] = [
  { id: "riverside-home", kind: "home", x: -24, z: 101, accent: "#7bbbc0" },
  { id: "corner-cafe", kind: "cafe", x: 24, z: 101, accent: "#d6a269" },
  { id: "makers-studio", kind: "studio", x: 56, z: 101, accent: "#8a9ad8" },
];

const byId = new Map(WALKABLE_PROPERTIES.map((property) => [property.id, property]));
const gates = new Map<string, CollisionWall>();

function wall(id: string, x: number, z: number, w: number, d: number, p: WalkableProperty): CollisionWall {
  return { id: p.id + "-" + id, active: true,
    bounds: { minX: p.x + x - w / 2, maxX: p.x + x + w / 2,
      minZ: p.z + z - d / 2, maxZ: p.z + z + d / 2 } };
}
export const WALKABLE_WALLS: CollisionWall[] = WALKABLE_PROPERTIES.flatMap((p) => {
  const gate = wall("entrance", 0, -5.05, 3.6, .18, p);
  gates.set(p.id, gate);
  return [
    wall("left-wall", -5.9, 0, .3, 10.2, p),
    wall("right-wall", 5.9, 0, .3, 10.2, p),
    wall("back-wall", 0, 5, 12, .3, p),
    wall("front-left", -3.9, -5, 4.2, .3, p),
    wall("front-right", 3.9, -5, 4.2, .3, p),
    // Furniture collision uses the same bounds as the visual geometry.
    wall("furniture-left", -3.2, 2.6, 2.8, 1.3, p),
    wall("furniture-right", 3.1, 2.5, 2.7, 2.6, p),
    gate,
  ];
});

/** Stable wall references: update the existing gate in place per frame. */
export function setPropertyDoorTravel(id: string, travel: number): void {
  const gate = gates.get(id);
  if (gate) gate.active = travel < 1.35;
}
export function isNearPropertyEntrance(id: string, x: number, z: number): boolean {
  const p = byId.get(id);
  if (!p) return false;
  return Math.hypot(x - p.x, z - (p.z - 5)) < 4.4;
}
export function isInsideWalkableInterior(x: number, z: number): boolean {
  return WALKABLE_PROPERTIES.some((p) => Math.abs(x - p.x) < 5.7 && Math.abs(z - p.z) < 4.8);
}
export function isInsideProperty(id: string, x: number, z: number): boolean {
  const p = byId.get(id);
  return Boolean(p && Math.abs(x - p.x) < 5.7 && Math.abs(z - p.z) < 4.8);
}


/** Vehicle bodies cannot fit through civilian entrances, even when doors open. */
export const WALKABLE_VEHICLE_BLOCKERS: CollisionWall[] = WALKABLE_PROPERTIES.map((p) =>
  wall("vehicle-only-entrance", 0, -5, 3.6, .3, p)
);
