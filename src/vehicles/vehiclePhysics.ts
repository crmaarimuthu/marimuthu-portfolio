/**
 * Vehicle dynamics: a planar *dynamic bicycle model* (single-track) with
 *  - front/rear tire lateral forces from slip angles, smoothly saturated
 *    at μ·Fz (tanh "magic-formula-lite"), with a friction circle on the
 *    driven axle,
 *  - longitudinal load transfer from acceleration/braking (weight
 *    transfer changes front/rear grip — braking into a corner tucks the
 *    nose, lifting off loosens the rear),
 *  - yaw inertia, aerodynamic drag and rolling resistance,
 *  - an engine torque curve, automatic gearbox, rev limiter and reverse,
 *  - handbrake (rear lock → reduced rear lateral grip, i.e. drifts),
 *  - rate-limited, speed-sensitive steering.
 * At walking speeds slip angles are ill-conditioned, so the model blends
 * into the kinematic bicycle model below ~4 m/s.
 *
 * Pure TypeScript, no three.js: integrated at a fixed step by
 * CityVehicles (FixedStepper) and unit-tested.
 *
 * Frames: heading h faces forward = (sin h, cos h); vehicle right =
 * (−cos h, sin h) (see player/cameraBasis.ts). Body-frame lateral velocity
 * `lateral` and `yawRate` are positive toward the RIGHT, so a right turn
 * has yawRate > 0 and dh/dt = −yawRate.
 */

export interface VehicleState {
  x: number;
  z: number;
  /** Yaw in radians. */
  heading: number;
  /** Signed longitudinal body speed, m/s (negative = reversing). */
  speed: number;
  /** Body-frame lateral velocity, m/s, + = sliding right. */
  lateral: number;
  /** Yaw rate, rad/s, + = turning right. */
  yawRate: number;
  /** Front road-wheel angle, rad, + = right. */
  steerAngle: number;
  /** Engine speed. */
  rpm: number;
  /** −1 reverse, 1..n forward. */
  gear: number;
  /** Accumulated wheel rotation (rad) for rendering. */
  wheelSpin: number;
  /** 0..1: how saturated the tires are (squeal / skid cues). */
  tireSlip: number;
  /** Longitudinal acceleration of the last step (m/s²), for weight transfer + HUD. */
  accel: number;
  braking: boolean;
  shiftTimer: number;
}

export interface VehicleControlInput {
  /** −1..1; positive accelerates forward, negative brakes then reverses. */
  throttle: number;
  /** −1..1; positive steers to the driver's RIGHT. */
  steer: number;
  /** Rear-wheel lock (Space). */
  handbrake?: boolean;
}

export type DriveLayout = "rwd" | "fwd" | "awd";

export interface VehicleSpec {
  mass: number; // kg
  wheelbase: number; // m
  /** Distance CG → front axle (m). */
  cgToFront: number;
  cgHeight: number; // m
  /** Yaw moment of inertia (kg·m²). */
  yawInertia: number;
  maxSteer: number; // rad
  steerSpeed: number; // rad/s
  /** Peak road friction coefficient. */
  mu: number;
  /** Normalized cornering stiffness (1/rad): lateral force per unit load per rad. */
  corneringStiffness: number;
  drive: DriveLayout;
  maxTorque: number; // N·m
  idleRpm: number;
  redlineRpm: number;
  gearRatios: number[];
  reverseRatio: number;
  finalDrive: number;
  wheelRadius: number; // m
  brakeForce: number; // N total
  /** 0.5·ρ·Cd·A (N per (m/s)²). */
  dragCoefficient: number;
  rollingResistance: number; // coefficient
  /** City governor / top-speed limiter (m/s). */
  maxForwardSpeed: number;
  maxReverseSpeed: number; // m/s magnitude
}

const G = 9.81;
const DRIVETRAIN_EFFICIENCY = 0.85;

function spec(base: Omit<VehicleSpec, "yawInertia"> & { yawInertia?: number }): VehicleSpec {
  const b = base.wheelbase - base.cgToFront;
  return { ...base, yawInertia: base.yawInertia ?? base.mass * base.cgToFront * b * 0.95 };
}

export const CAR_SPEC: VehicleSpec = spec({
  mass: 1450, wheelbase: 2.7, cgToFront: 1.2, cgHeight: 0.55,
  maxSteer: 0.6, steerSpeed: 2.4, mu: 1.0, corneringStiffness: 10, drive: "fwd",
  maxTorque: 300, idleRpm: 850, redlineRpm: 6500,
  gearRatios: [3.5, 2.1, 1.45, 1.1, 0.88, 0.72], reverseRatio: 3.3, finalDrive: 3.9, wheelRadius: 0.32,
  brakeForce: 13500, dragCoefficient: 0.42, rollingResistance: 0.013,
  maxForwardSpeed: 38, maxReverseSpeed: 7,
});

export const SPORTS_CAR_SPEC: VehicleSpec = spec({
  mass: 1380, wheelbase: 2.6, cgToFront: 1.22, cgHeight: 0.46,
  maxSteer: 0.58, steerSpeed: 2.8, mu: 1.12, corneringStiffness: 12, drive: "rwd",
  maxTorque: 470, idleRpm: 900, redlineRpm: 7600,
  gearRatios: [3.2, 2.2, 1.6, 1.25, 1.0, 0.82], reverseRatio: 3.1, finalDrive: 3.6, wheelRadius: 0.33,
  brakeForce: 15500, dragCoefficient: 0.36, rollingResistance: 0.012,
  maxForwardSpeed: 50, maxReverseSpeed: 8,
});

export const TRUCK_SPEC: VehicleSpec = spec({
  mass: 4200, wheelbase: 3.6, cgToFront: 1.5, cgHeight: 1.05,
  maxSteer: 0.55, steerSpeed: 1.8, mu: 0.9, corneringStiffness: 8, drive: "rwd",
  maxTorque: 750, idleRpm: 650, redlineRpm: 3800,
  gearRatios: [5.2, 3.1, 2.0, 1.4, 1.0], reverseRatio: 5.0, finalDrive: 4.1, wheelRadius: 0.42,
  brakeForce: 30000, dragCoefficient: 0.9, rollingResistance: 0.016,
  maxForwardSpeed: 27, maxReverseSpeed: 5,
});

/** Push-back acceleration (m/s²) for a vehicle without a reverse gear. */
const RIDER_PUSH_ACCEL = 1.0;

export const MOTORCYCLE_SPEC: VehicleSpec = spec({
  mass: 270, wheelbase: 1.45, cgToFront: 0.72, cgHeight: 0.62,
  maxSteer: 0.5, steerSpeed: 3.2, mu: 1.1, corneringStiffness: 11, drive: "rwd",
  maxTorque: 105, idleRpm: 1200, redlineRpm: 11000,
  gearRatios: [2.7, 1.95, 1.55, 1.3, 1.13, 1.0], reverseRatio: 0, finalDrive: 5.2, wheelRadius: 0.31,
  brakeForce: 2900, dragCoefficient: 0.32, rollingResistance: 0.015,
  maxForwardSpeed: 45, maxReverseSpeed: 2,
});

export function createVehicleState(pose: { x: number; z: number; heading: number }): VehicleState {
  return {
    x: pose.x, z: pose.z, heading: pose.heading,
    speed: 0, lateral: 0, yawRate: 0, steerAngle: 0,
    rpm: 0, gear: 1, wheelSpin: 0, tireSlip: 0, accel: 0, braking: false, shiftTimer: 0,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Smooth tire saturation: linear (−c·Fz·α) for small slip, capped at μ·Fz. */
export function tireLateralForce(slipAngle: number, load: number, mu: number, stiffness: number): number {
  if (load <= 0) return 0;
  const peak = mu * load;
  return -peak * Math.tanh((stiffness * slipAngle) / mu);
}

/** Engine torque curve: rises from idle, plateaus mid-range, tapers to redline. */
export function engineTorque(rpm: number, s: VehicleSpec): number {
  const t = clamp((rpm - s.idleRpm) / (s.redlineRpm - s.idleRpm), 0, 1);
  return s.maxTorque * (0.62 + 0.38 * Math.sin(Math.PI * Math.min(1, t * 1.15)));
}

function rpmFor(speed: number, gear: number, s: VehicleSpec): number {
  const ratio = gear < 0 ? s.reverseRatio : s.gearRatios[Math.max(0, gear - 1)] ?? 1;
  return (Math.abs(speed) / s.wheelRadius) * ratio * s.finalDrive * (60 / (2 * Math.PI));
}

/** Steering lock reduces with speed so highway inputs do not flip the car. */
export function speedSensitiveSteerLimit(speed: number, s: VehicleSpec): number {
  const v = Math.abs(speed);
  return s.maxSteer / (1 + (v / 16) * (v / 16) * 1.6);
}

const MAX_INTERNAL_STEP = 1 / 120;

export function stepVehicle(
  state: VehicleState,
  control: VehicleControlInput,
  s: VehicleSpec,
  dt: number,
): VehicleState {
  if (!Number.isFinite(dt) || dt <= 0 || !Number.isFinite(control.throttle) || !Number.isFinite(control.steer)) return state;
  if (!Number.isFinite(state.x) || !Number.isFinite(state.z) || !Number.isFinite(state.heading) || !Number.isFinite(state.speed)) return state;
  const total = Math.min(dt, 0.1);
  const steps = Math.max(1, Math.ceil(total / MAX_INTERNAL_STEP));
  const h = total / steps;
  let st = state;
  for (let i = 0; i < steps; i++) st = integrate(st, control, s, h);
  return st;
}

function integrate(st: VehicleState, control: VehicleControlInput, s: VehicleSpec, h: number): VehicleState {
  const throttle = clamp(control.throttle, -1, 1);
  const steerInput = clamp(control.steer, -1, 1);
  const handbrake = Boolean(control.handbrake);
  const a = s.cgToFront;
  const b = s.wheelbase - a;
  const u = st.speed;
  const v = Number.isFinite(st.lateral) ? st.lateral : 0;
  const r = Number.isFinite(st.yawRate) ? st.yawRate : 0;

  // --- Steering: rate-limited toward a speed-sensitive target, faster return to centre.
  const target = steerInput * speedSensitiveSteerLimit(u, s);
  const centering = steerInput === 0 ? 1.7 : 1;
  const maxDelta = s.steerSpeed * centering * h;
  const delta = st.steerAngle + clamp(target - st.steerAngle, -maxDelta, maxDelta);

  // --- Gear / drive intent.
  let gear = st.gear;
  let shiftTimer = Math.max(0, st.shiftTimer - h);
  let driveCommand = 0; // −1..1 signed (negative = reverse drive)
  let brakeCommand = 0;
  if (throttle > 0) {
    if (u < -0.6) brakeCommand = throttle;
    else { if (gear < 0) { gear = 1; shiftTimer = 0.2; } driveCommand = throttle; }
  } else if (throttle < 0) {
    if (u > 0.6) brakeCommand = -throttle;
    else if (s.maxReverseSpeed > 0) { if (gear > 0) { gear = -1; shiftTimer = 0.25; } driveCommand = throttle; }
    else brakeCommand = -throttle;
  }

  // --- Automatic gearbox with hysteresis.
  let rpm = rpmFor(u, gear, s);
  if (gear > 0 && shiftTimer <= 0) {
    if (rpm > s.redlineRpm * 0.92 && gear < s.gearRatios.length) { gear++; shiftTimer = 0.32; }
    else if (rpm < s.redlineRpm * 0.38 && gear > 1) { gear--; shiftTimer = 0.32; }
  }
  rpm = Math.max(s.idleRpm, rpmFor(u, gear, s));
  const ratio = gear < 0 ? s.reverseRatio : s.gearRatios[gear - 1] ?? 1;
  const limiter = rpm >= s.redlineRpm ? 0 : 1;
  const shifting = shiftTimer > 0.12 ? 0.25 : 1; // torque dip while the clutch is open

  // --- Loads with longitudinal weight transfer.
  const weight = s.mass * G;
  const transfer = (s.mass * st.accel * s.cgHeight) / s.wheelbase;
  const fzFront = clamp((weight * b) / s.wheelbase - transfer, weight * 0.08, weight * 0.92);
  const fzRear = weight - fzFront;
  const driveLoad = s.drive === "fwd" ? fzFront : s.drive === "rwd" ? fzRear : weight;

  // --- Longitudinal forces.
  let fDrive = 0;
  if (driveCommand !== 0) {
    // No reverse gear (the motorcycle): the rider paddles it back with
    // their feet, ~1 m/s² up to maxReverseSpeed. It used to creep at 0.22 m/s.
    const wheelForce = gear < 0 && ratio === 0
      ? s.mass * RIDER_PUSH_ACCEL
      : (engineTorque(rpm, s) * ratio * s.finalDrive * DRIVETRAIN_EFFICIENCY) / s.wheelRadius;
    fDrive = wheelForce * driveCommand * limiter * shifting;
    // Governors: city top speed and reverse speed.
    if (fDrive > 0) fDrive *= clamp((s.maxForwardSpeed - u) / 3, 0, 1);
    else fDrive *= clamp((s.maxReverseSpeed + u) / 1.5, 0, 1);
    fDrive = clamp(fDrive, -s.mu * driveLoad, s.mu * driveLoad);
  }
  const motionSign = Math.tanh(u / 0.4);
  const fBrake = -motionSign * s.brakeForce * brakeCommand;
  const fHandbrake = handbrake ? -motionSign * Math.min(s.brakeForce * 0.45, s.mu * fzRear * 0.8) : 0;
  const fDrag = -s.dragCoefficient * u * Math.abs(u);
  const fRoll = -motionSign * s.rollingResistance * weight;
  // Off-throttle in gear: engine braking (~0.5 m/s²), fading out near standstill.
  const fEngineBrake = driveCommand === 0 && brakeCommand === 0
    ? -motionSign * 0.05 * weight * Math.min(1, Math.abs(u) / 3) : 0;

  // --- Lateral tire forces (dynamic model).
  const uAbs = Math.max(Math.abs(u), 0.8);
  const vFrontLat = v + a * r;
  const longTireF = u * Math.cos(delta) + vFrontLat * Math.sin(delta);
  const latTireF = -u * Math.sin(delta) + vFrontLat * Math.cos(delta);
  const slipFront = Math.atan2(latTireF, Math.max(Math.abs(longTireF), 0.8));
  const slipRear = Math.atan2(v - b * r, uAbs);
  const rearMu = handbrake ? s.mu * 0.38 : s.mu;
  let fyFront = tireLateralForce(slipFront, fzFront, s.mu, s.corneringStiffness);
  let fyRear = tireLateralForce(slipRear, fzRear, rearMu, s.corneringStiffness);
  // Traction / stability control: like a production car's TCS, engine force
  // on a driven axle is cut so the cornering force that axle is asking for
  // keeps priority. Without it full throttle in a low gear eats the whole
  // friction circle: an RWD car spins, an FWD car stops steering. The
  // handbrake is deliberately exempt so drifts still work.
  if (fDrive !== 0) {
    const tcAxle = (load: number, mu: number, fy: number) => {
      const max = mu * load;
      return Math.max(max * 0.3, Math.sqrt(Math.max(0, max * max - (0.95 * fy) * (0.95 * fy))));
    };
    const tcLimit = s.drive === "rwd" ? tcAxle(fzRear, rearMu, fyRear)
      : s.drive === "fwd" ? tcAxle(fzFront, s.mu, fyFront)
      : tcAxle(fzRear, rearMu, fyRear) + tcAxle(fzFront, s.mu, fyFront);
    fDrive = clamp(fDrive, -tcLimit, tcLimit);
  }
  // Friction circle on the driven/braked axle(s).
  const rearLong = (s.drive !== "fwd" ? Math.abs(fDrive) : 0) + Math.abs(fHandbrake) + Math.abs(fBrake) * 0.4;
  const frontLong = (s.drive !== "rwd" ? Math.abs(fDrive) : 0) + Math.abs(fBrake) * 0.6;
  fyRear = clampCircle(fyRear, rearLong, rearMu * fzRear);
  fyFront = clampCircle(fyFront, frontLong, s.mu * fzFront);

  const fxFront = -fyFront * Math.sin(delta);
  const fyFrontBody = fyFront * Math.cos(delta);
  const fLong = fDrive + fBrake + fHandbrake + fDrag + fRoll + fEngineBrake + fxFront;

  // Semi-implicit Euler in the body frame.
  const du = fLong / s.mass + v * r;
  let uNext = u + du * h;
  // Braking/friction never reverses direction by itself.
  if (driveCommand === 0 && Math.sign(uNext) !== Math.sign(u) && u !== 0) uNext = 0;
  const vDyn = v + ((fyFrontBody + fyRear) / s.mass - u * r) * h;
  const rDyn = r + ((a * fyFrontBody - b * fyRear) / s.yawInertia) * h;

  // Kinematic bicycle at low speed (well-conditioned at u → 0).
  const rKin = (uNext * Math.tan(delta)) / s.wheelbase;
  const vKin = rKin * b;
  const blend = clamp((Math.abs(uNext) - 1.5) / 3, 0, 1);
  let rNext = rKin + (rDyn - rKin) * blend;
  let vNext = vKin + (vDyn - vKin) * blend;
  if (Math.abs(uNext) < 0.05 && driveCommand === 0) { uNext = 0; rNext = 0; vNext = 0; }

  // Pose integration in world frame.
  const fx = Math.sin(st.heading), fz = Math.cos(st.heading);
  const rx = -Math.cos(st.heading), rz = Math.sin(st.heading);
  const x = st.x + (fx * uNext + rx * vNext) * h;
  const z = st.z + (fz * uNext + rz * vNext) * h;
  const heading = wrap(st.heading - rNext * h);

  const slip = Math.max(
    Math.abs(Math.tanh((s.corneringStiffness * slipFront) / s.mu)),
    Math.abs(Math.tanh((s.corneringStiffness * slipRear) / rearMu)),
  );
  return {
    x, z, heading,
    speed: uNext,
    lateral: vNext,
    yawRate: rNext,
    steerAngle: delta,
    rpm,
    gear,
    wheelSpin: (st.wheelSpin + (uNext / s.wheelRadius) * h) % (Math.PI * 2000),
    tireSlip: Math.abs(uNext) > 2 ? slip : 0,
    accel: (uNext - u) / h - v * r,
    braking: brakeCommand > 0.05 || handbrake,
    shiftTimer,
  };
}

function clampCircle(lateral: number, longitudinal: number, max: number): number {
  const remaining = Math.sqrt(Math.max(0, max * max - longitudinal * longitudinal));
  return clamp(lateral, -remaining, remaining);
}

function wrap(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

/** Motorcycle visual lean from lateral acceleration: φ = atan(u·r / g), + = lean right. */
export function motorcycleLean(state: VehicleState): number {
  const u = Math.abs(state.speed);
  if (u < 1.5) return 0;
  const lean = Math.atan((state.speed * state.yawRate) / G);
  return clamp(lean * clamp((u - 1.5) / 3, 0, 1), -0.8, 0.8);
}

/**
 * Collision response against a static obstacle with outward contact
 * normal (nx, nz): reflect the normal velocity component with restitution
 * and apply tangential friction, instead of zeroing speed.
 */
export function applyContactResponse(
  state: VehicleState,
  nx: number,
  nz: number,
  restitution = 0.22,
  friction = 0.35,
): VehicleState {
  const len = Math.hypot(nx, nz);
  if (len < 1e-9) return state;
  const n = { x: nx / len, z: nz / len };
  const fx = Math.sin(state.heading), fz = Math.cos(state.heading);
  const rx = -Math.cos(state.heading), rz = Math.sin(state.heading);
  let wx = fx * state.speed + rx * state.lateral;
  let wz = fz * state.speed + rz * state.lateral;
  const vn = wx * n.x + wz * n.z;
  if (vn >= 0) return state; // separating already
  const tx = wx - vn * n.x, tz = wz - vn * n.z;
  wx = tx * (1 - friction) - vn * restitution * n.x;
  wz = tz * (1 - friction) - vn * restitution * n.z;
  return {
    ...state,
    speed: wx * fx + wz * fz,
    lateral: wx * rx + wz * rz,
    yawRate: state.yawRate * 0.5,
    accel: 0,
  };
}
