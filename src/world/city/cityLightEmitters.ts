import { alwaysOn, nightActivation, type LightEmitter } from "@/engine/rendering/LightPool";
import { CITY_STREETLIGHTS, STREETLIGHT_ARM_REACH, streetlightArmYaw } from "./cityLayout";
import { CEILING_FIXTURES, WALKABLE_PROPERTIES } from "./walkableLayout";

/**
 * Every light source in the city as pooled emitter data (see LightPool).
 * Positions mirror the visual fixtures; only the nearest K become real
 * lights at any moment.
 */
export const CITY_LIGHT_EMITTERS: LightEmitter[] = [
  // LED street lamps (≈4000 K), on from dusk to dawn.
  ...CITY_STREETLIGHTS.map((l) => ({
    id: l.id,
    x: l.x + Math.sin(streetlightArmYaw(l.id)) * STREETLIGHT_ARM_REACH,
    y: 4.5,
    z: l.z + Math.cos(streetlightArmYaw(l.id)) * STREETLIGHT_ARM_REACH,
    color: "#ffd9a8", intensity: 26, distance: 16, activation: nightActivation,
  })),
  // Interior ceiling lights of the walkable properties: always on, so the
  // interiors read as lit even in daytime (sun only enters via the door).
  // They sit at the first two visible fixtures: warm 2700 K pendants in the
  // home and cafe, neutral 4000 K panels in the studio.
  ...WALKABLE_PROPERTIES.flatMap((p) => CEILING_FIXTURES[p.kind].slice(0, 2).map((f, i) => ({
    id: p.id + (i === 0 ? "-ceiling-main" : "-ceiling-back"),
    x: p.x + f.x, y: p.kind === "studio" ? 2.95 : 2.25, z: p.z + f.z,
    color: p.kind === "studio" ? "#fff1dc" : "#ffd9a6",
    intensity: i === 0 ? 9 : 7, distance: 10, activation: alwaysOn,
  }))),
  // Bus shelters.
  { id: "shelter-west", x: -44, y: 2.3, z: -8, color: "#d9f9ff", intensity: 5, distance: 7, activation: nightActivation },
  { id: "shelter-east", x: 44, y: 2.3, z: -8, color: "#d9f9ff", intensity: 5, distance: 7, activation: nightActivation },
  // Plaza landmark.
  { id: "landmark", x: 0, y: 10.5, z: 90, color: "#73f6e5", intensity: 16, distance: 24, activation: () => 0.35 + 0.65 * nightActivation() },
];
