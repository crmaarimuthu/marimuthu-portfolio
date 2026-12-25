/**
 * Arcade vehicle physics — a deliberately simple, predictable model
 * (throttle/brake/steer, no suspension or wheel slip), matching the
 * project's pure-logic-plus-tests pattern (see playerMovement.ts).
 * Heading convention matches PlayerTransform: forward = (sin h, cos h).
 */

export interface VehicleState {
  x: number;
  z: number;
  /** Yaw in radians. */
  heading: number;
  /** Signed speed in m/s (negative = reversing). */
  speed: number;
}

export interface VehicleControlInput {
  /** -1..1; positive accelerates forward, negative brakes then reverses. */
  throttle: number;
  /** -1..1; positive steers toward -heading (screen-right at neutral camera). */
  steer: number;
}

export interface VehicleSpec {
  maxForwardSpeed: number; // m/s
  maxReverseSpeed: number; // m/s (positive magnitude)
  acceleration: number; // m/s^2
  brakeDeceleration: number; // m/s^2
  /** Passive deceleration toward 0 when there is no throttle input. */
  rollingFriction: number; // m/s^2
  /** Yaw rate at full steering input and full speed. */
  turnRate: number; // rad/s
  wheelbaseMeters?: number; // approximate axle separation for kinematic bicycle steering
}

export const CAR_SPEC: VehicleSpec = {
  maxForwardSpeed: 16,
  maxReverseSpeed: 5,
  acceleration: 9,
  brakeDeceleration: 18,
  rollingFriction: 4,
  turnRate: 1.7,
  wheelbaseMeters: 2.7,
};

export const SPORTS_CAR_SPEC: VehicleSpec = {
  maxForwardSpeed: 22,
  maxReverseSpeed: 6,
  acceleration: 13,
  brakeDeceleration: 22,
  rollingFriction: 4,
  turnRate: 2.0,
  wheelbaseMeters: 2.5,
};

export const TRUCK_SPEC: VehicleSpec = {
  maxForwardSpeed: 12,
  maxReverseSpeed: 4,
  acceleration: 6,
  brakeDeceleration: 14,
  rollingFriction: 4,
  turnRate: 1.2,
  wheelbaseMeters: 3.6,
};

export const MOTORCYCLE_SPEC: VehicleSpec = {
  maxForwardSpeed: 20,
  maxReverseSpeed: 3,
  acceleration: 12,
  brakeDeceleration: 20,
  rollingFriction: 4,
  turnRate: 2.4,
  wheelbaseMeters: 1.45,
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function stepVehicle(
  state: VehicleState,
  control: VehicleControlInput,
  spec: VehicleSpec,
  dt: number,
): VehicleState {
  if (!Number.isFinite(dt) || dt <= 0 || !Number.isFinite(control.throttle) || !Number.isFinite(control.steer) || !Object.values(state).every(Number.isFinite)) return state;
  const throttle = clamp(control.throttle, -1, 1);
  const steer = clamp(control.steer, -1, 1);

  let speed = state.speed;
  let x = state.x;
  let z = state.z;
  let heading = state.heading;
  // Fixed-sized substeps make braking and turning stable through frame drops.
  const steps = Math.ceil(Math.min(dt, 0.1) / (1 / 60));
  const h = Math.min(dt, 0.1) / steps;
  for (let i = 0; i < steps; i++) {

  if (throttle > 0) {
    if (speed < 0) {
      // Braking out of reverse.
      speed = Math.min(0, speed + spec.brakeDeceleration * throttle * h);
    } else {
      speed += spec.acceleration * throttle * h;
    }
  } else if (throttle < 0) {
    if (speed > 0) {
      // Braking from forward motion.
      speed = Math.max(0, speed + spec.brakeDeceleration * throttle * h);
    } else {
      speed += spec.acceleration * throttle * h;
    }
  } else {
    // Coast: rolling friction decays speed toward zero without crossing it.
    const decay = spec.rollingFriction * h;
    if (speed > 0) speed = Math.max(0, speed - decay);
    else if (speed < 0) speed = Math.min(0, speed + decay);
  }

  speed = clamp(speed, -spec.maxReverseSpeed, spec.maxForwardSpeed);

  // Kinematic bicycle approximation. Reducing steering lock at speed
  // prevents unrealistic instant 90-degree rotations on highways.
  const speedRatio = clamp(Math.abs(speed) / spec.maxForwardSpeed, 0, 1);
  const steeringAngle = -steer * 0.52 * (1 - 0.72 * speedRatio);
  const yawRate = clamp(speed * Math.tan(steeringAngle) / (spec.wheelbaseMeters ?? 2.7), -spec.turnRate, spec.turnRate);
  const nextHeading = heading + yawRate * h;
  const midpoint = heading + yawRate * h * 0.5;
  x += Math.sin(midpoint) * speed * h;
  z += Math.cos(midpoint) * speed * h;
  heading = nextHeading;
  }
  heading = Math.atan2(Math.sin(heading), Math.cos(heading));
  return { x, z, heading, speed };
}
