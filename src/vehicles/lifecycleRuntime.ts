import * as THREE from "three";
import type { SeatPose } from "@/characters/avatar/PersonAvatar";
import { initialLifecycle, lifecyclePose, type LifecyclePose, type LifecycleState } from "./vehicleLifecycle";
import { seatTargets, type VehicleAnchors } from "./seatTargets";

/**
 * Shared view of the player's vehicle lifecycle. CityVehicles writes it
 * every frame; PlayerCapsule (placement) and PersonAvatar (seat IK) read
 * it. Seat targets are built from the vehicle group's current world matrix,
 * so the rider stays rigidly attached whatever order the frame callbacks
 * run in.
 */
export const lifecycleRuntime = {
  state: initialLifecycle() as LifecycleState,
  pose: lifecyclePose(initialLifecycle()) as LifecyclePose,
  /** Instance group of the vehicle in use. */
  vehicle: null as THREE.Object3D | null,
  anchors: null as VehicleAnchors | null,
  /** Player root in vehicle space while attached (mount point → seat). */
  localRoot: new THREE.Vector3(),
  /** APPROACHING: world start and mount point of the walk. */
  approachFrom: { x: 0, z: 0, heading: 0 },
  approachTo: { x: 0, z: 0, heading: 0 },
  /** APPROACHING: the walk, from → (corners of the body) → door; see approachPath.ts. */
  approachPath: [] as { x: number; z: number }[],
  /** Vehicle steer angle (rad, + right), rider lean (rad), braking 0..1. */
  steer: 0,
  lean: 0,
  braking: 0,
  /** E was pressed while moving: the vehicle brakes to a stop, then the player gets out. */
  exitPending: false,
  /** The last exit request found no clear spot beside, in front of or behind the vehicle. */
  exitBlocked: false,
  /** Transitions completed, for the browser checks. */
  counts: { entries: 0, exits: 0 },
};

const pose: SeatPose = {
  weight: 0, kind: "car",
  hip: new THREE.Vector3(), footL: new THREE.Vector3(), footR: new THREE.Vector3(),
  handL: new THREE.Vector3(), handR: new THREE.Vector3(),
  forward: new THREE.Vector3(), up: new THREE.Vector3(), pitch: 0, roll: 0,
};
const q = new THREE.Quaternion();

/** The player's seat pose this frame, or null on foot. */
export function currentSeatPose(): SeatPose | null {
  const r = lifecycleRuntime;
  if (!r.pose.attached || !r.vehicle || !r.anchors) return null;
  const m = r.vehicle.matrixWorld;
  const t = seatTargets(r.anchors, r.steer);
  pose.weight = r.pose.seat;
  pose.kind = r.anchors.kind;
  pose.hip.set(...t.hip).applyMatrix4(m);
  pose.footL.set(...t.footL).applyMatrix4(m);
  pose.footR.set(...t.footR).applyMatrix4(m);
  pose.handL.set(...t.handL).applyMatrix4(m);
  pose.handR.set(...t.handR).applyMatrix4(m);
  r.vehicle.getWorldQuaternion(q);
  pose.forward.set(0, 0, 1).applyQuaternion(q);
  pose.up.set(0, 1, 0).applyQuaternion(q);
  // Riders tuck toward the bars (and lean a little further into turns than
  // the bike); drivers recline against the seat back. + pitch = forward.
  const bike = r.anchors.kind === "bike";
  // Sport-bike tuck (~46°) keeps the grips within reach; cars recline.
  pose.pitch = (bike ? 0.8 : -0.24) + 0.12 * r.braking;
  pose.roll = bike ? r.lean * 0.35 : 0;
  return pose;
}
