import measured from "./vehicleAnchors.json";
import {
  CAR_SPEC,
  MOTORCYCLE_SPEC,
  SPORTS_CAR_SPEC,
  TRUCK_SPEC,
  type VehicleSpec,
} from "./vehiclePhysics";

/**
 * Vehicle model catalogue. Every model is realistic and licence-verified
 * (assets/ASSET_LICENSES.md):
 *  - "concept": the Khronos CarConcept sample (CC-BY 4.0), prepared by
 *    tools/prepare-car-model.mjs in three detail levels;
 *  - every other type: vinish.dev vehicle models (CC BY 4.0), prepared by
 *    tools/prepare-vehicle-models.mjs from their shipped LOD1 (close) and
 *    LOD2 (far, cabin and engine bay removed, materials baked to
 *    vertex colour) meshes.
 * All models are authored at real-world size, so `length` is the measured
 * bounding-box length, not a scale target.
 */

export type VehicleModelId =
  | "sedan"
  | "suv"
  | "taxi"
  | "police"
  | "van"
  | "delivery"
  | "truck"
  | "motorcycle"
  | "concept";

export interface VehicleModelDefinition {
  id: VehicleModelId;
  label: string;
  spec: VehicleSpec;
  /** Measured model length (metres), used for lamps and collision. */
  length: number;
  /**
   * Detail levels. `near` is used for the player's car on HIGH/ULTRA,
   * `mid` up close otherwise, `far` beyond CAR_FAR_LOD_DISTANCE and at
   * every distance on LOW.
   */
  lods: { near: string; mid: string; far: string };
  /** Keep the authored livery (taxi, police): placements may not repaint it. */
  livery?: boolean;
}

/** Distance (m) at which a realistic car switches to its far LOD. */
export const CAR_FAR_LOD_DISTANCE = 28;

function vinish(id: VehicleModelId, label: string, spec: VehicleSpec, length: number, livery = false): VehicleModelDefinition {
  const mid = `/models/vehicles/${id}.glb`;
  return { id, label, spec, length, livery, lods: { near: mid, mid, far: `/models/vehicles/${id}-far.glb` } };
}

export const VEHICLE_MODELS: Record<VehicleModelId, VehicleModelDefinition> = {
  sedan: vinish("sedan", "Electric Fastback", CAR_SPEC, 4.6),
  suv: vinish("suv", "SUV", CAR_SPEC, 5.17),
  taxi: vinish("taxi", "Taxi", CAR_SPEC, 4.81, true),
  police: vinish("police", "Patrol Car", SPORTS_CAR_SPEC, 5.05, true),
  van: vinish("van", "Van", CAR_SPEC, 5.97),
  delivery: vinish("delivery", "Box Truck", TRUCK_SPEC, 6.65, true),
  truck: vinish("truck", "Pickup Truck", TRUCK_SPEC, 5.72),
  motorcycle: vinish("motorcycle", "Sport Bike", MOTORCYCLE_SPEC, 2.04, true),
  concept: {
    id: "concept",
    label: "Concept GT",
    spec: SPORTS_CAR_SPEC,
    length: 4.36,
    lods: {
      near: "/models/vehicles/concept-car.glb",
      mid: "/models/vehicles/concept-car-lod.glb",
      far: "/models/vehicles/concept-car-far.glb",
    },
  },
};

const MEASURED = measured as Record<VehicleModelId, { width: number; track?: number; height: number }>;

/** Roof height for the camera boom test (metres), measured from the GLB (tools/measure-vehicle-anchors.mjs). */
export function parkedVehicleHeight(model: VehicleModelId): number {
  return MEASURED[model].height;
}

/**
 * Body half-width (m) for collision, measured from the GLB: half the wheel
 * track plus a 5 cm body overhang (mirrors excluded: taxi 1.88 m track vs
 * 2.11 m with mirrors), the whole width for the motorcycle (0.81 m).
 */
export function vehicleHalfWidth(model: VehicleModelId): number {
  const m = MEASURED[model];
  return model === "motorcycle" || !m.track ? m.width / 2 : m.track / 2 + 0.05;
}


export interface ParkedVehiclePlacement {
  /** Unique instance id (multiple instances may share a model). */
  instanceId: string;
  model: VehicleModelId;
  x: number;
  z: number;
  heading: number;
  /** Shown in the interaction prompt ("E — Drive My Car"). */
  promptLabel: string;
  /** Body paint for realistic models. */
  paint?: string;
}

/**
 * Every parked vehicle is drivable. The player's own car and bike sit
 * on the office forecourt beside the entrance plaza; the rest are
 * street-parked variety along the main road curb lanes.
 */
export const PARKED_VEHICLES: ParkedVehiclePlacement[] = [
  // The player's vehicles, right outside the office.
  { instanceId: "my-car", model: "concept", x: 8, z: -9, heading: Math.PI / 2, promptLabel: "Drive My Car", paint: "#8a0e16" },
  { instanceId: "my-bike", model: "motorcycle", x: 5, z: -9, heading: Math.PI / 2, promptLabel: "Ride My Bike" },
  // Street parking in curb bays beside the main road (off the traffic
  // lanes at z=2/z=6 used by TrafficVehicles' loops).
  { instanceId: "street-taxi", model: "taxi", x: -30, z: -1.5, heading: Math.PI / 2, promptLabel: "Drive the Taxi" },
  { instanceId: "street-suv", model: "suv", x: -18, z: -1.5, heading: Math.PI / 2, promptLabel: "Drive the SUV" },
  { instanceId: "street-police", model: "police", x: 20, z: -1.5, heading: -Math.PI / 2, promptLabel: "Drive the Police Car" },
  { instanceId: "street-van", model: "van", x: 32, z: -1.5, heading: -Math.PI / 2, promptLabel: "Drive the Van" },
  { instanceId: "street-hatch", model: "concept", x: -42, z: 9.5, heading: -Math.PI / 2, promptLabel: "Drive the Graphite GT", paint: "#2b2e33" },
  { instanceId: "street-race", model: "concept", x: 40, z: 9.5, heading: Math.PI / 2, promptLabel: "Drive the Pearl GT", paint: "#d9dcdf" },
  { instanceId: "street-truck", model: "truck", x: -8, z: 46.5, heading: Math.PI / 2, promptLabel: "Drive the Truck" },
  { instanceId: "street-delivery", model: "delivery", x: 12, z: 57.5, heading: -Math.PI / 2, promptLabel: "Drive the Delivery Truck" },
];

/** Reach for the drive prompt is measured to the body: see vehicleReach.ts (VEHICLE_ENTER_REACH). */
export { VEHICLE_ENTER_REACH } from "./vehicleReach";
