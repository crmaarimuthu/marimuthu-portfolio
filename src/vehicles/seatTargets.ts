import anchorsJson from "./vehicleAnchors.json";
import type { VehicleModelId } from "./vehicleConfig";

/**
 * Driver/rider anchor points, measured from the licensed GLBs by
 * tools/measure-vehicle-anchors.mjs (the far meshes have no interior, so
 * the close meshes are measured once). Vehicle-group space: forward +Z,
 * +X is the vehicle's left (the driver's side), y = 0 on the ground.
 */
export type Vec3 = [number, number, number];

export interface CarAnchors {
  kind: "car";
  steering: Vec3;
  steeringRadius: number;
  hip: Vec3;
  footL: Vec3;
  footR: Vec3;
  door?: { name: string; hinge: Vec3; length: number; side: number };
  /** Where the player stands to get in (beside the driver's door). */
  mount: Vec3;
  /** Hood camera lens (centre line, above the bonnet) and the bonnet point below it; null bonnet = cab-over. */
  hood?: { eye: Vec3; bonnet: Vec3 | null };
}
export interface BikeAnchors {
  kind: "bike";
  gripL: Vec3;
  gripR: Vec3;
  hip: Vec3;
  footL: Vec3;
  footR: Vec3;
  mount: Vec3;
}
export type VehicleAnchors = CarAnchors | BikeAnchors;

export const VEHICLE_ANCHORS = anchorsJson as unknown as Record<VehicleModelId, VehicleAnchors>;

/** Hood camera for vehicles without a measured one (the motorcycle): over the tank. */
export const DEFAULT_HOOD_CAMERA = { forward: 0.35, height: 1.22 } as const;

/**
 * Hood camera lens in vehicle space: metres ahead of the vehicle centre and
 * above the ground. Measured per model; a fixed rig put the lens inside the
 * SUV, police car and delivery truck bodies.
 */
export function hoodCamera(model: string | null | undefined): { forward: number; height: number } {
  const a = model ? VEHICLE_ANCHORS[model as VehicleModelId] : undefined;
  if (!a || a.kind !== "car" || !a.hood) return DEFAULT_HOOD_CAMERA;
  return { forward: a.hood.eye[2], height: a.hood.eye[1] };
}

/** Steering-wheel turns per radian of road-wheel angle (visual), and its limit. */
export const STEERING_WHEEL_RATIO = 3.2;
export const STEERING_WHEEL_MAX = 2.0;
/** Must match realisticCar.STEERING_TILT: the rim's top leans toward the dashboard. */
const TILT = 0.4;
/** Hands at "ten to two". */
const GRIP_ANGLE = (58 * Math.PI) / 180;

export function steeringWheelRotation(steerAngle: number): number {
  return Math.max(-STEERING_WHEEL_MAX, Math.min(STEERING_WHEEL_MAX, steerAngle * STEERING_WHEEL_RATIO));
}

export interface SeatTargets {
  hip: Vec3;
  footL: Vec3;
  footR: Vec3;
  handL: Vec3;
  handR: Vec3;
}

/**
 * Hand, foot and hip targets in vehicle space for a steer angle (radians,
 * positive = right turn). Car: the hands hold the rim and turn with it.
 * Motorcycle: the grips turn about the steering head.
 */
export function seatTargets(a: VehicleAnchors, steerAngle: number): SeatTargets {
  if (a.kind === "car") {
    const rot = steeringWheelRotation(steerAngle);
    const [cx, cy, cz] = a.steering;
    const r = a.steeringRadius * 0.92;
    // Rim "up" and the driver's right (−X) in vehicle space.
    const up: Vec3 = [0, Math.cos(TILT), Math.sin(TILT)];
    // ψ is measured clockwise from the top as the driver sees it.
    const grip = (psi: number): Vec3 => {
      const c = Math.cos(psi), s = Math.sin(psi);
      // Palm a little toward the driver from the rim's centre line.
      return [cx - r * s, cy + r * c * up[1] - 0.02, cz + r * c * up[2] - 0.03];
    };
    return { hip: a.hip, footL: a.footL, footR: a.footR, handL: grip(-GRIP_ANGLE + rot), handR: grip(GRIP_ANGLE + rot) };
  }
  // Handlebars turn about the steering head (vertical approximation):
  // a right turn moves the left grip forward, like the front wheel (yaw −steer).
  const phi = -steerAngle;
  const headZ = (a.gripL[2] + a.gripR[2]) / 2 + 0.06;
  const turn = ([x, y, z]: Vec3): Vec3 => {
    const dz = z - headZ;
    return [x * Math.cos(phi) + dz * Math.sin(phi), y, headZ - x * Math.sin(phi) + dz * Math.cos(phi)];
  };
  return { hip: a.hip, footL: a.footL, footR: a.footR, handL: turn(a.gripL), handR: turn(a.gripR) };
}
