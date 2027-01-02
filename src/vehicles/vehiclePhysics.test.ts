import { describe, expect, it } from "vitest";
import {
  applyContactResponse,
  CAR_SPEC,
  createVehicleState,
  motorcycleLean,
  MOTORCYCLE_SPEC,
  speedSensitiveSteerLimit,
  SPORTS_CAR_SPEC,
  stepVehicle,
  tireLateralForce,
  TRUCK_SPEC,
  type VehicleControlInput,
  type VehicleSpec,
  type VehicleState,
} from "./vehiclePhysics";
import { forwardVector, rightVector } from "@/player/cameraBasis";

const AT_REST: VehicleState = createVehicleState({ x: 0, z: 0, heading: 0 });

function run(state: VehicleState, control: VehicleControlInput, seconds: number, spec: VehicleSpec = CAR_SPEC, hz = 120): VehicleState {
  let s = state;
  const dt = 1 / hz;
  for (let i = 0; i < Math.round(seconds * hz); i++) s = stepVehicle(s, control, spec, dt);
  return s;
}
const dot = (a: { x: number; z: number }, b: { x: number; z: number }) => a.x * b.x + a.z * b.z;

describe("stepVehicle — robustness", () => {
  it("does not propagate invalid frame durations or inputs", () => {
    expect(stepVehicle(AT_REST, { throttle: 1, steer: 1 }, CAR_SPEC, NaN)).toBe(AT_REST);
    expect(stepVehicle(AT_REST, { throttle: Infinity, steer: 0 }, CAR_SPEC, 0.016)).toBe(AT_REST);
    expect(stepVehicle(AT_REST, { throttle: 1, steer: 0 }, CAR_SPEC, 0)).toBe(AT_REST);
  });

  it("substeps long frames and keeps yaw normalized", () => {
    const s = stepVehicle({ ...AT_REST, heading: 17 }, { throttle: 1, steer: 1 }, CAR_SPEC, 0.1);
    expect(Math.abs(s.heading)).toBeLessThanOrEqual(Math.PI);
    expect(s.speed).toBeGreaterThan(0);
  });

  it("stays finite under a long random input sequence for every spec", () => {
    for (const spec of [CAR_SPEC, SPORTS_CAR_SPEC, TRUCK_SPEC, MOTORCYCLE_SPEC]) {
      let s = AT_REST;
      let seed = 42;
      for (let i = 0; i < 6000; i++) {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        const t = ((seed >> 8) % 200) / 100 - 1;
        const st = ((seed >> 16) % 200) / 100 - 1;
        s = stepVehicle(s, { throttle: t, steer: st, handbrake: i % 97 < 10 }, spec, 1 / 60);
      }
      expect([s.x, s.z, s.speed, s.lateral, s.yawRate, s.rpm].every(Number.isFinite)).toBe(true);
    }
  });
});

describe("longitudinal dynamics", () => {
  it("accelerates forward along +z at heading 0", () => {
    const s = run(AT_REST, { throttle: 1, steer: 0 }, 1);
    expect(s.speed).toBeGreaterThan(2);
    expect(s.z).toBeGreaterThan(0);
    expect(Math.abs(s.x)).toBeLessThan(1e-6);
  });

  it("0–100 km/h takes a plausible time (4–14 s) for a road car", () => {
    let s = AT_REST;
    let t = 0;
    while (s.speed < 27.8 && t < 20) { s = stepVehicle(s, { throttle: 1, steer: 0 }, CAR_SPEC, 1 / 120); t += 1 / 120; }
    expect(t).toBeGreaterThan(4);
    expect(t).toBeLessThan(14);
  });

  it("shifts up through the gears as speed builds and respects the governor", () => {
    const s = run(AT_REST, { throttle: 1, steer: 0 }, 25);
    expect(s.gear).toBeGreaterThan(3);
    expect(s.speed).toBeLessThanOrEqual(CAR_SPEC.maxForwardSpeed + 0.5);
    expect(s.rpm).toBeLessThanOrEqual(CAR_SPEC.redlineRpm + 1);
  });

  it("coasts to a stop without oscillating past zero", () => {
    const moving = run(AT_REST, { throttle: 1, steer: 0 }, 2);
    const stopped = run(moving, { throttle: 0, steer: 0 }, 40);
    expect(stopped.speed).toBe(0);
  });

  it("brakes much harder than it coasts, and braking never flips into reverse by itself", () => {
    const moving = run(AT_REST, { throttle: 1, steer: 0 }, 4);
    const braked = run(moving, { throttle: -1, steer: 0 }, 0.5);
    const coasted = run(moving, { throttle: 0, steer: 0 }, 0.5);
    expect(braked.speed).toBeLessThan(coasted.speed - 2);
    expect(braked.speed).toBeGreaterThanOrEqual(0);
    expect(braked.braking).toBe(true);
  });

  it("reverses when brake is held from rest, capped at reverse speed", () => {
    const s = run(AT_REST, { throttle: -1, steer: 0 }, 6);
    expect(s.speed).toBeLessThan(0);
    expect(s.speed).toBeGreaterThanOrEqual(-CAR_SPEC.maxReverseSpeed - 0.5);
    expect(s.gear).toBe(-1);
    expect(s.z).toBeLessThan(0);
  });

  // Regression (live audit): the bike has no reverse gear and crept back at 0.22 m/s.
  it("a motorcycle is paddled backwards, up to its reverse speed", () => {
    const s = run(AT_REST, { throttle: -1, steer: 0 }, 4, MOTORCYCLE_SPEC);
    expect(s.speed).toBeLessThan(-1.5);
    expect(s.speed).toBeGreaterThanOrEqual(-MOTORCYCLE_SPEC.maxReverseSpeed - 0.1);
    expect(s.z).toBeLessThan(-2);
  });

  it("braking transfers weight forward (negative accel) while accelerating transfers it back", () => {
    const moving = run(AT_REST, { throttle: 1, steer: 0 }, 3);
    expect(moving.accel).toBeGreaterThan(0);
    const braking = run(moving, { throttle: -1, steer: 0 }, 0.2);
    expect(braking.accel).toBeLessThan(-5);
  });
});

describe("steering direction (left/right regression)", () => {
  it("does not turn while stationary", () => {
    const s = stepVehicle(AT_REST, { throttle: 0, steer: 1 }, CAR_SPEC, 0.5);
    expect(s.heading).toBe(0);
  });

  it.each([0, Math.PI / 2, -2.2])("steer > 0 (D) turns the car to the driver's RIGHT (heading %s)", (h) => {
    const start = { ...AT_REST, heading: h };
    const right = rightVector(h);
    const cruising = run(start, { throttle: 0.6, steer: 0 }, 2);
    const turned = run(cruising, { throttle: 0.4, steer: 1 }, 1.5);
    const displacement = { x: turned.x - cruising.x, z: turned.z - cruising.z };
    expect(dot(displacement, right)).toBeGreaterThan(1);
    expect(turned.yawRate).toBeGreaterThan(0);
    // Facing has rotated clockwise (toward the old right vector).
    expect(dot(forwardVector(turned.heading), right)).toBeGreaterThan(0.2);
  });

  it("steer < 0 (A) turns LEFT", () => {
    const cruising = run(AT_REST, { throttle: 0.6, steer: 0 }, 2);
    const turned = run(cruising, { throttle: 0.4, steer: -1 }, 1.5);
    expect(dot({ x: turned.x - cruising.x, z: turned.z - cruising.z }, rightVector(0))).toBeLessThan(-1);
  });

  it("reversing with wheels turned right swings the REAR to the driver's right, like a real car", () => {
    const s = run(AT_REST, { throttle: -1, steer: 1 }, 2.5);
    expect(s.speed).toBeLessThan(0);
    // Nose rotates counter-clockwise (toward the old left) → heading increases.
    expect(s.heading).toBeGreaterThan(0);
    // The car's CG backs away along −Z while drifting toward its right (−X at heading 0).
    expect(s.x).toBeLessThan(0);
  });

  it("steering is rate-limited (no instant full lock) and speed-sensitive", () => {
    const one = stepVehicle(run(AT_REST, { throttle: 1, steer: 0 }, 1), { throttle: 0, steer: 1 }, CAR_SPEC, 1 / 120);
    expect(one.steerAngle).toBeLessThan(0.05);
    expect(speedSensitiveSteerLimit(30, CAR_SPEC)).toBeLessThan(speedSensitiveSteerLimit(5, CAR_SPEC) * 0.5);
  });
});

describe("tires, handbrake and grip", () => {
  it("tire force is linear for small slip and saturates at μ·Fz", () => {
    const fz = 5000;
    const small = tireLateralForce(0.01, fz, 1, 10);
    expect(small).toBeCloseTo(-10 * fz * 0.01, -1);
    expect(Math.abs(tireLateralForce(1.2, fz, 1, 10))).toBeLessThanOrEqual(fz + 1e-6);
  });

  it("lateral acceleration in a steady corner never exceeds ~μ·g", () => {
    const fast = run(AT_REST, { throttle: 1, steer: 0 }, 5);
    const cornering = run(fast, { throttle: 0.3, steer: 1 }, 3);
    const latAccel = Math.abs(cornering.speed * cornering.yawRate);
    expect(latAccel).toBeLessThan(CAR_SPEC.mu * 9.81 * 1.15);
  });

  it("handbrake at speed produces a slide (lateral velocity) and more rotation", () => {
    const fast = run(AT_REST, { throttle: 1, steer: 0 }, 4, SPORTS_CAR_SPEC);
    const normal = run(fast, { throttle: 0, steer: 0.6 }, 0.8, SPORTS_CAR_SPEC);
    const drift = run(fast, { throttle: 0, steer: 0.6, handbrake: true }, 0.8, SPORTS_CAR_SPEC);
    expect(Math.abs(drift.lateral)).toBeGreaterThan(Math.abs(normal.lateral));
    expect(drift.tireSlip).toBeGreaterThan(0.5);
    expect(drift.speed).toBeLessThan(normal.speed);
  });

  it("is frame-rate independent: 30 Hz and 144 Hz callers end within 2% (internal substeps)", () => {
    const a = run(AT_REST, { throttle: 1, steer: 0.4 }, 3, CAR_SPEC, 30);
    const b = run(AT_REST, { throttle: 1, steer: 0.4 }, 3, CAR_SPEC, 144);
    const da = Math.hypot(a.x, a.z), db = Math.hypot(b.x, b.z);
    expect(Math.abs(da - db) / db).toBeLessThan(0.02);
  });
});

describe("motorcycle lean and collision response", () => {
  it("leans into the turn (right turn → positive lean)", () => {
    const fast = run(AT_REST, { throttle: 1, steer: 0 }, 3, MOTORCYCLE_SPEC);
    const turning = run(fast, { throttle: 0.4, steer: 0.6 }, 1, MOTORCYCLE_SPEC);
    expect(motorcycleLean(turning)).toBeGreaterThan(0.1);
    expect(motorcycleLean(AT_REST)).toBe(0);
  });

  it("bounces off a wall with restitution instead of stopping dead or passing through", () => {
    const moving = { ...AT_REST, speed: 10 }; // heading 0 → moving +Z
    const hit = applyContactResponse(moving, 0, -1); // wall normal points back toward −Z
    expect(hit.speed).toBeLessThan(0);
    expect(hit.speed).toBeGreaterThan(-10);
  });

  it("ignores contacts the car is already moving away from", () => {
    const moving = { ...AT_REST, speed: 10 };
    expect(applyContactResponse(moving, 0, 1)).toBe(moving);
  });
});

describe("traction control under full throttle", () => {
  // Mirrors the browser check: hold W, then W+D, then W+A (world-capture.mjs).
  for (const [name, spec] of [["RWD sports car", SPORTS_CAR_SPEC], ["FWD sedan", CAR_SPEC], ["truck", TRUCK_SPEC]] as const) {
    it(`${name} turns right then left without spinning or ploughing`, () => {
      let s = createVehicleState({ x: 0, z: 0, heading: Math.PI / 2 });
      const run = (t: number, steer: number) => {
        for (let i = 0; i < t * 60; i++) s = stepVehicle(s, { throttle: 1, steer }, spec, 1 / 60);
      };
      run(1.5, 0);
      const h0 = s.heading;
      run(0.9, 1);
      const dRight = s.heading - h0;
      const h1 = s.heading;
      run(0.9, -1);
      const dLeft = s.heading - h1;
      expect(dRight).toBeLessThan(-0.1); // turned right (heading decreases)
      expect(dRight).toBeGreaterThan(-1.0); // ...but did not spin
      expect(dLeft).toBeGreaterThan(0.1); // and the left input recovers
    });
  }

  it("still lets the handbrake break the rear loose", () => {
    let s = { ...createVehicleState({ x: 0, z: 0, heading: 0 }), speed: 15, gear: 2 };
    for (let i = 0; i < 40; i++) s = stepVehicle(s, { throttle: 0.4, steer: 1, handbrake: true }, SPORTS_CAR_SPEC, 1 / 60);
    expect(s.tireSlip).toBeGreaterThan(0.8);
  });
});
