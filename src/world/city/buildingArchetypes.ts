import { CITY_BUILDINGS, type CityBuildingPlacement } from "./cityLayout";

/**
 * Urban-planning pass over the authoritative lot list in cityLayout.ts:
 * every lot keeps its footprint (collision is unchanged) but gets a
 * district-appropriate archetype, height and roof, replacing the uniform
 * 8–14 m toy blocks with a believable skyline gradient: glass towers
 * downtown, mid-rise brick/plaster apartments with ground-floor shops,
 * and low pitched-roof houses in the outer neighbourhoods.
 */
export type FacadeStyle = "glass" | "concrete" | "brick" | "plaster";
export type RoofKind = "flat" | "gable";

export interface BuildingArchetype {
  id: string;
  x: number;
  z: number;
  rotationY: number;
  width: number;
  depth: number;
  height: number;
  style: FacadeStyle;
  roof: RoofKind;
  /** Ground-floor storefront glazing + illuminated sign band. */
  storefront: boolean;
  /** 0..1 deterministic per-building seed (window lighting, tint). */
  seed: number;
  district: "downtown" | "midtown" | "commercial" | "residential" | "suburb";
}

export const FLOOR_HEIGHT = 3.3;
export const GROUND_FLOOR_HEIGHT = 4.2;

function seedFrom(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10007) / 10007;
}

function floorsToHeight(floors: number, storefront: boolean): number {
  return (storefront ? GROUND_FLOOR_HEIGHT + (floors - 1) * FLOOR_HEIGHT : floors * FLOOR_HEIGHT) + 0.9;
}

export function archetypeFor(b: CityBuildingPlacement): BuildingArchetype {
  const seed = seedFrom(b.id);
  const prefix = b.id.replace(/-\d+$/, "");
  const base = { id: b.id, x: b.x, z: b.z, rotationY: b.rotationY, width: b.footprint, depth: b.footprint, seed };
  const pick = <T,>(list: T[]) => list[Math.floor(seed * list.length) % list.length];
  switch (prefix) {
    case "midtown-north": {
      const floors = 9 + Math.floor(seed * 9);
      return { ...base, height: floorsToHeight(floors, false), style: "glass", roof: "flat", storefront: false, district: "midtown" };
    }
    case "main-north": {
      const glass = seed > 0.45;
      const floors = glass ? 7 + Math.floor(seed * 6) : 4 + Math.floor(seed * 3);
      return { ...base, height: floorsToHeight(floors, true), style: glass ? "glass" : "concrete", roof: "flat", storefront: true, district: "downtown" };
    }
    case "office-west":
    case "office-east":
      return { ...base, height: floorsToHeight(4 + Math.floor(seed * 2), true), style: "concrete", roof: "flat", storefront: true, district: "commercial" };
    case "south-row":
      return { ...base, height: floorsToHeight(3 + Math.floor(seed * 3), true), style: "brick", roof: "flat", storefront: true, district: "commercial" };
    case "north-row":
      return { ...base, height: floorsToHeight(4 + Math.floor(seed * 4), false), style: pick<FacadeStyle>(["plaster", "brick", "plaster"]), roof: "flat", storefront: false, district: "residential" };
    default: {
      // Outer neighbourhoods: two-to-three storey houses with pitched roofs.
      const floors = 2 + Math.floor(seed * 2);
      return {
        ...base,
        width: b.footprint * 0.85,
        depth: b.footprint * 0.78,
        height: floors * FLOOR_HEIGHT + 0.4,
        style: pick<FacadeStyle>(["plaster", "brick"]),
        roof: "gable",
        storefront: false,
        district: "suburb",
      };
    }
  }
}

export const BUILDING_ARCHETYPES: BuildingArchetype[] = CITY_BUILDINGS.map(archetypeFor);
