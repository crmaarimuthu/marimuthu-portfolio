import type { CollisionWall } from "@/world/office/collision";
import type { PropId } from "@/world/props/Prop";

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

/** Interior height: floor top at 0.06 m, ceiling plane at 3.17 m. */
export const INTERIOR_CEILING_Y = 3.17;

/**
 * Furniture footprints in the property frame (door in the -z wall): x, z,
 * width (x), depth (z). They mirror the rendered pieces in
 * WalkableDistrict and become collision boxes, so the player walks round
 * the sofa instead of through it.
 */
export interface Footprint { id: string; x: number; z: number; w: number; d: number }
export const FURNITURE_FOOTPRINTS: Record<PropertyKind, Footprint[]> = {
  home: [
    { id: "sofa", x: -2.6, z: 3.9, w: 1.6, d: 0.7 },
    { id: "coffee-table", x: -2.6, z: 2.5, w: 1.2, d: 0.6 },
    { id: "dining", x: 3.4, z: 1.2, w: 1.4, d: 2.26 },
    { id: "bookshelf", x: -5.45, z: -3.5, w: 0.58, d: 1.37 },
    { id: "shelf", x: 1.6, z: 4.6, w: 1.0, d: 0.26 },
  ],
  cafe: [
    { id: "counter", x: -3.2, z: 2.6, w: 2.9, d: 1.35 },
    { id: "coffee-cart", x: -3.4, z: 4.28, w: 2.17, d: 1.07 },
    ...([[-4, -1.6], [-1.4, -1.6], [1.4, -1.6], [4, -1.6], [1.4, 1.0], [4, 1.0]] as const).map(([x, z], i) => ({ id: "table-" + i, x, z, w: 0.8, d: 0.8 })),
  ],
  studio: [
    { id: "desk-left", x: -2.8, z: 3.8, w: 2.0, d: 0.95 },
    { id: "desk-right", x: 2.4, z: 3.8, w: 2.0, d: 0.95 },
    { id: "shelves", x: -5.4, z: 0.2, w: 0.5, d: 1.1 },
    { id: "drawers", x: 5.5, z: -3.2, w: 0.49, d: 1.14 },
    { id: "lounge", x: 3.6, z: -1.2, w: 1.0, d: 1.0 },
  ],
};

/**
 * Ceiling fixtures (x, z in the property frame). The first two of each
 * kind are also pooled light emitters (cityLightEmitters); the rest only
 * glow (emissive + bloom), which costs no per-fragment light evaluation.
 */
export const CEILING_FIXTURES: Record<PropertyKind, Array<{ x: number; z: number }>> = {
  home: [{ x: -2.6, z: 2.4 }, { x: 3.4, z: 1.2 }, { x: 0.4, z: -2.6 }],
  cafe: [{ x: 2.7, z: -0.3 }, { x: -3.2, z: 2.6 }],
  studio: [{ x: -2.8, z: 3.0 }, { x: 2.4, z: 3.0 }, { x: -2.8, z: -1.2 }, { x: 2.4, z: -1.2 }],
};

/** Every model each room mounts (WalkableDistrict preloads them; walkableLayout.test checks the list against its JSX). */
export const INTERIOR_PROPS: Record<PropertyKind, readonly PropId[]> = {
  home: ["modern_ceiling_lamp_01", "Sofa_01", "side_table_01", "standing_picture_frame_01", "modern_coffee_table_01", "ArmChair_01",
    "Ottoman_01", "Television_01", "Shelf_01", "wooden_bookshelf_worn", "dining_table", "painted_wooden_chair_02", "potted_plant_04",
    "hanging_picture_frame_01"],
  cafe: ["hanging_industrial_lamp", "CashRegister_01", "CoffeeCart_01", "round_wooden_table_02", "ceramic_vase_01", "bar_chair_round_01",
    "wall_clock", "WoodenTable_02", "potted_plant_04"],
  studio: ["metal_office_desk", "classic_laptop", "office_notepads", "modern_arm_chair_01", "desk_lamp_arm_01", "steel_frame_shelves_01",
    "drawer_cabinet", "mid_century_lounge_chair", "side_table_01", "potted_plant_04", "wall_clock"],
};
export const EXTERIOR_PROPS: readonly PropId[] = ["planter_box_01", "exterior_aircon_unit", "metal_trash_can"];

const byId = new Map(WALKABLE_PROPERTIES.map((property) => [property.id, property]));
const gates = new Map<string, CollisionWall>();

function wall(id: string, x: number, z: number, w: number, d: number, p: WalkableProperty): CollisionWall {
  return { id: p.id + "-" + id, active: true,
    bounds: { minX: p.x + x - w / 2, maxX: p.x + x + w / 2,
      minZ: p.z + z - d / 2, maxZ: p.z + z + d / 2 } };
}
/** Furniture the camera cannot pass over; the rest is at most table or sofa height. */
const TALL_FURNITURE = new Set(["bookshelf", "shelf", "shelves", "drawers", "coffee-cart"]);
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
    ...FURNITURE_FOOTPRINTS[p.kind].map((f) => ({ ...wall("furniture-" + f.id, f.x, f.z, f.w, f.d, p), height: TALL_FURNITURE.has(f.id) ? 2.1 : 1.1 })),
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
