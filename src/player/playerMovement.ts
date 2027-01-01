import type { InputState } from "@/engine/input/InputManager";
import { cameraRelativeDirection, dampAngle, headingOf } from "./cameraBasis";

export interface PlayerTransform {
  x: number;
  z: number;
  /** Yaw in radians; forward = (sin h, cos h). */
  heading: number;
}

/** Full locomotion state simulated at a fixed step (see PlayerCapsule). */
export interface LocomotionState extends PlayerTransform {
  /** Planar velocity, m/s. */
  vx: number;
  vz: number;
  /** Feet height above ground, m. */
  y: number;
  vy: number;
  grounded: boolean;
  crouching: boolean;
}

/** Real-world-plausible gait speeds (m/s). */
/** Crouch walk: matched to the captured creeping walk (0.56 m/s) played at 2×. */
export const CROUCH_SPEED = 1.1;
export const WALK_SPEED = 1.6;
export const RUN_SPEED = 3.9;
export const SPRINT_SPEED = 6.4;
/** Exponential approach rates (1/s): higher = snappier. */
export const ACCELERATION_RATE = 9;
export const DECELERATION_RATE = 12;
export const AIR_CONTROL = 0.18;
export const TURN_RATE = 11;
export const GRAVITY = -20;
export const JUMP_SPEED = 6.0;

export type Gait = "idle" | "crouch" | "walk" | "run" | "sprint";

export function createLocomotionState(t: PlayerTransform = { x: 0, z: 0, heading: 0 }): LocomotionState {
  return { ...t, vx: 0, vz: 0, y: 0, vy: 0, grounded: true, crouching: false };
}

export function targetGaitSpeed(input: Pick<InputState, "running" | "walking">, crouching: boolean): number {
  if (crouching) return CROUCH_SPEED;
  if (input.walking) return WALK_SPEED;
  if (input.running) return SPRINT_SPEED;
  return RUN_SPEED;
}

export function gaitFor(speed: number, crouching: boolean): Gait {
  if (speed < 0.2) return "idle";
  if (crouching) return "crouch";
  if (speed < (WALK_SPEED + RUN_SPEED) / 2) return "walk";
  if (speed < (RUN_SPEED + SPRINT_SPEED) / 2) return "run";
  return "sprint";
}

export interface LocomotionOptions {
  /** First-person: body always faces the camera; input strafes. */
  firstPerson?: boolean;
  /**
   * Ground height under the body after this step (terrain, kerbs, stairs).
   * Rises ≤ MAX_STEP_UP are stepped onto; larger drops start a fall.
   */
  groundY?: number;
}

/** Tallest ledge (m) climbed without jumping — kerbs, single stairs. */
export const MAX_STEP_UP = 0.4;
/** Drop (m) beyond which the body leaves the ground instead of snapping down. */
export const MAX_STEP_DOWN = 0.35;

export interface LocomotionStepResult {
  state: LocomotionState;
  /** Downward speed at touchdown this step (0 if no landing). */
  landedImpact: number;
  jumped: boolean;
}

/**
 * One fixed simulation step of on-foot locomotion. Pure (no three.js), so
 * direction, speed, acceleration and frame-rate independence are unit
 * tested without a browser.
 */
export function stepLocomotion(
  current: LocomotionState,
  input: Pick<InputState, "moveX" | "moveY" | "running" | "walking" | "jumpPressed">,
  dt: number,
  cameraYaw: number,
  options: LocomotionOptions = {},
): LocomotionStepResult {
  if (!Number.isFinite(dt) || dt <= 0 || !Number.isFinite(cameraYaw)) {
    return { state: current, landedImpact: 0, jumped: false };
  }
  const moveX = Number.isFinite(input.moveX) ? input.moveX : 0;
  const moveY = Number.isFinite(input.moveY) ? input.moveY : 0;
  const magnitude = Math.min(1, Math.hypot(moveX, moveY));
  const dir = cameraRelativeDirection(moveX, moveY, cameraYaw);
  const speed = targetGaitSpeed(input, current.crouching);
  const desiredX = dir.x * speed;
  const desiredZ = dir.z * speed;

  const currentSpeed = Math.hypot(current.vx, current.vz);
  const accelerating = magnitude > 0 && speed * magnitude >= currentSpeed;
  let rate = accelerating ? ACCELERATION_RATE : DECELERATION_RATE;
  if (!current.grounded) rate *= AIR_CONTROL;
  const k = 1 - Math.exp(-rate * dt);
  let vx = current.vx + (desiredX - current.vx) * k;
  let vz = current.vz + (desiredZ - current.vz) * k;
  if (magnitude === 0 && Math.hypot(vx, vz) < 0.02) {
    vx = 0;
    vz = 0;
  }

  let heading = current.heading;
  if (options.firstPerson) {
    heading = cameraYaw;
  } else if (magnitude > 0) {
    // Face the *intended* direction (input), not the lagging velocity, so
    // turning reads as deliberate rather than drifting.
    heading = dampAngle(current.heading, headingOf(dir), TURN_RATE, dt);
  }

  // Vertical: ground following, jump, gravity, landing.
  const groundY = Number.isFinite(options.groundY) ? (options.groundY as number) : 0;
  let { y, vy, grounded } = current;
  let jumped = false;
  if (grounded) {
    if (groundY < y - MAX_STEP_DOWN) grounded = false; // walked off a ledge
    else if (groundY - y <= MAX_STEP_UP) y = groundY; // step up kerbs / follow slopes
  }
  if (input.jumpPressed && grounded && !current.crouching) {
    vy = JUMP_SPEED;
    grounded = false;
    jumped = true;
  }
  let landedImpact = 0;
  if (!grounded) {
    vy += GRAVITY * dt;
    y += vy * dt;
    if (y <= groundY) {
      landedImpact = -vy;
      y = groundY;
      vy = 0;
      grounded = true;
    }
  }

  return {
    state: {
      x: current.x + vx * dt,
      z: current.z + vz * dt,
      heading,
      vx,
      vz,
      y,
      vy,
      grounded,
      crouching: current.crouching,
    },
    landedImpact,
    jumped,
  };
}

/**
 * After the collision resolver pushed the body from `proposed` to
 * `resolved`, remove the velocity component pointing into the obstacle so
 * the player slides along walls instead of sticking or jittering.
 */
export function slideVelocityAlongContact(
  state: LocomotionState,
  proposed: { x: number; z: number },
  resolved: { x: number; z: number },
): LocomotionState {
  const nx = resolved.x - proposed.x;
  const nz = resolved.z - proposed.z;
  const len = Math.hypot(nx, nz);
  if (len < 1e-6) return { ...state, x: resolved.x, z: resolved.z };
  const ux = nx / len;
  const uz = nz / len;
  const into = state.vx * ux + state.vz * uz;
  return {
    ...state,
    x: resolved.x,
    z: resolved.z,
    vx: into < 0 ? state.vx - into * ux : state.vx,
    vz: into < 0 ? state.vz - into * uz : state.vz,
  };
}

/**
 * Backwards-compatible single-step helper (velocity-less). Kept so older
 * callers/tests keep working; new code should use stepLocomotion.
 */
export function computeNextPlayerTransform(
  current: PlayerTransform,
  input: InputState,
  dt: number,
  cameraYaw = 0,
): PlayerTransform {
  if (!Number.isFinite(dt) || dt <= 0 || !Number.isFinite(cameraYaw) || !Number.isFinite(input.moveX) || !Number.isFinite(input.moveY)) return current;
  if (input.moveX === 0 && input.moveY === 0) return current;
  const dir = cameraRelativeDirection(input.moveX, input.moveY, cameraYaw);
  const speed = targetGaitSpeed(input, false);
  return {
    x: current.x + dir.x * speed * dt,
    z: current.z + dir.z * speed * dt,
    heading: dampAngle(current.heading, headingOf(dir), TURN_RATE, dt),
  };
}
