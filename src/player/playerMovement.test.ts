import { describe, expect, it } from "vitest";
import {
  createLocomotionState,
  gaitFor,
  JUMP_SPEED,
  RUN_SPEED,
  slideVelocityAlongContact,
  SPRINT_SPEED,
  stepLocomotion,
  computeNextPlayerTransform,
  type LocomotionState,
} from "./playerMovement";
import { cameraRelativeDirection, forwardVector, rightVector } from "./cameraBasis";
import { emptyInputState, type InputState } from "@/engine/input/InputManager";

function input(over: Partial<InputState>): InputState {
  return { ...emptyInputState(), ...over };
}

function simulate(seconds: number, hz: number, over: Partial<InputState>, yaw = 0, start?: LocomotionState) {
  let s = start ?? createLocomotionState();
  const dt = 1 / hz;
  const steps = Math.round(seconds * hz);
  for (let i = 0; i < steps; i++) s = stepLocomotion(s, input(over), dt, yaw).state;
  return s;
}

const dot = (a: { x: number; z: number }, b: { x: number; z: number }) => a.x * b.x + a.z * b.z;

describe("camera basis (left/right regression — mirrored A/D bug)", () => {
  it("screen-right at yaw 0 is −X in three.js' right-handed frame", () => {
    const r = rightVector(0);
    expect(r.x).toBeCloseTo(-1);
    expect(r.z).toBeCloseTo(0);
  });

  it("right = forward × up for every yaw", () => {
    for (let yaw = -Math.PI; yaw <= Math.PI; yaw += Math.PI / 7) {
      const f = forwardVector(yaw);
      const r = rightVector(yaw);
      // (fx,0,fz) × (0,1,0) = (−fz, 0, fx)
      expect(r.x).toBeCloseTo(-f.z);
      expect(r.z).toBeCloseTo(f.x);
    }
  });

  it.each([0, Math.PI / 2, -Math.PI / 2, Math.PI, 0.73, -2.4])("D moves toward camera-right and A toward camera-left (yaw %s)", (yaw) => {
    const right = rightVector(yaw);
    const d = simulate(0.5, 120, { moveX: 1 }, yaw);
    const a = simulate(0.5, 120, { moveX: -1 }, yaw);
    expect(dot({ x: d.x, z: d.z }, right)).toBeGreaterThan(0.5);
    expect(dot({ x: a.x, z: a.z }, right)).toBeLessThan(-0.5);
  });

  it.each([0, Math.PI / 3, -2.1])("W moves away from the camera and S toward it (yaw %s)", (yaw) => {
    const fwd = forwardVector(yaw);
    const w = simulate(0.5, 120, { moveY: 1 }, yaw);
    const s = simulate(0.5, 120, { moveY: -1 }, yaw);
    expect(dot({ x: w.x, z: w.z }, fwd)).toBeGreaterThan(0.5);
    expect(dot({ x: s.x, z: s.z }, fwd)).toBeLessThan(-0.5);
  });

  it("all eight directions map to their expected world direction", () => {
    const yaw = 0.4;
    for (let k = 0; k < 8; k++) {
      const angle = (k * Math.PI) / 4;
      const mx = Math.round(Math.sin(angle));
      const my = Math.round(Math.cos(angle));
      const norm = Math.hypot(mx, my);
      const expected = cameraRelativeDirection(mx / norm, my / norm, yaw);
      const s = simulate(1, 120, { moveX: mx / norm, moveY: my / norm }, yaw);
      const len = Math.hypot(s.x, s.z);
      expect(dot({ x: s.x / len, z: s.z / len }, expected)).toBeGreaterThan(0.999);
    }
  });

  it("character faces the pressed direction (D turns the body to screen-right)", () => {
    const s = simulate(1, 120, { moveX: 1 }, 0);
    const facing = forwardVector(s.heading);
    expect(dot(facing, rightVector(0))).toBeGreaterThan(0.99);
  });

  it("camera rotation does not reverse controls: D stays camera-right after a 180° orbit", () => {
    const yaw = Math.PI;
    const s = simulate(0.5, 120, { moveX: 1 }, yaw);
    expect(dot({ x: s.x, z: s.z }, rightVector(yaw))).toBeGreaterThan(0.5);
    expect(s.x).toBeGreaterThan(0); // at yaw π, camera-right is +X
  });
});

describe("smooth, frame-rate independent locomotion", () => {
  it("accelerates smoothly instead of jumping to full speed", () => {
    const first = stepLocomotion(createLocomotionState(), input({ moveY: 1 }), 1 / 120, 0).state;
    expect(Math.hypot(first.vx, first.vz)).toBeLessThan(RUN_SPEED * 0.2);
    const later = simulate(1, 120, { moveY: 1 });
    expect(Math.hypot(later.vx, later.vz)).toBeCloseTo(RUN_SPEED, 1);
  });

  it("decelerates to a stop after the key is released", () => {
    const moving = simulate(1, 120, { moveY: 1 });
    const stopped = simulate(1, 120, {}, 0, moving);
    expect(stopped.vx).toBe(0);
    expect(stopped.vz).toBe(0);
  });

  it("covers the same distance at 30, 60 and 144 Hz (within 3%)", () => {
    const d30 = simulate(2, 30, { moveY: 1 }).z;
    const d60 = simulate(2, 60, { moveY: 1 }).z;
    const d144 = simulate(2, 144, { moveY: 1 }).z;
    expect(Math.abs(d30 - d144) / d144).toBeLessThan(0.03);
    expect(Math.abs(d60 - d144) / d144).toBeLessThan(0.03);
  });

  it("diagonal input is not faster than straight input", () => {
    const n = Math.SQRT1_2;
    const diag = simulate(2, 120, { moveX: n, moveY: n });
    const straight = simulate(2, 120, { moveY: 1 });
    expect(Math.hypot(diag.x, diag.z)).toBeCloseTo(Math.hypot(straight.x, straight.z), 3);
  });

  it("sprint is faster than run, walk is slower", () => {
    const run = simulate(2, 120, { moveY: 1 });
    const sprint = simulate(2, 120, { moveY: 1, running: true });
    const walk = simulate(2, 120, { moveY: 1, walking: true });
    expect(Math.hypot(sprint.vx, sprint.vz)).toBeCloseTo(SPRINT_SPEED, 1);
    expect(sprint.z).toBeGreaterThan(run.z);
    expect(walk.z).toBeLessThan(run.z);
  });

  it("crouching reduces speed and prevents jumping", () => {
    const crouched = { ...createLocomotionState(), crouching: true };
    const s = simulate(2, 120, { moveY: 1, jumpPressed: true }, 0, crouched);
    expect(Math.hypot(s.vx, s.vz)).toBeLessThan(1.5);
    expect(s.y).toBe(0);
  });

  it("rejects invalid frame time and NaN input without moving", () => {
    const s0 = createLocomotionState();
    expect(stepLocomotion(s0, input({ moveY: 1 }), NaN, 0).state).toBe(s0);
    expect(stepLocomotion(s0, input({ moveY: NaN }), 1 / 60, 0).state.x).toBe(0);
  });

  it("gait classification follows speed", () => {
    expect(gaitFor(0, false)).toBe("idle");
    expect(gaitFor(1.5, false)).toBe("walk");
    expect(gaitFor(RUN_SPEED, false)).toBe("run");
    expect(gaitFor(SPRINT_SPEED, false)).toBe("sprint");
    expect(gaitFor(1.2, true)).toBe("crouch");
  });
});

describe("jump and landing", () => {
  it("jumps once, follows a ballistic arc and lands back on the ground", () => {
    let s = createLocomotionState();
    const r = stepLocomotion(s, input({ jumpPressed: true }), 1 / 120, 0);
    expect(r.jumped).toBe(true);
    s = r.state;
    let peak = 0;
    let impact = 0;
    for (let i = 0; i < 240; i++) {
      const step = stepLocomotion(s, input({}), 1 / 120, 0);
      s = step.state;
      peak = Math.max(peak, s.y);
      if (step.landedImpact > 0) impact = step.landedImpact;
    }
    expect(peak).toBeCloseTo((JUMP_SPEED * JUMP_SPEED) / 40, 1);
    expect(s.grounded).toBe(true);
    expect(s.y).toBe(0);
    expect(impact).toBeGreaterThan(4);
  });

  it("cannot double-jump while airborne", () => {
    let s = stepLocomotion(createLocomotionState(), input({ jumpPressed: true }), 1 / 120, 0).state;
    const again = stepLocomotion(s, input({ jumpPressed: true }), 1 / 120, 0);
    expect(again.jumped).toBe(false);
    s = again.state;
    expect(s.vy).toBeLessThan(JUMP_SPEED);
  });
});

describe("wall sliding", () => {
  it("removes the velocity component into a wall but keeps the tangential one", () => {
    const s = { ...createLocomotionState(), vx: 2, vz: 3 };
    // Wall on +X side pushed the body back toward −X.
    const out = slideVelocityAlongContact(s, { x: 1, z: 0 }, { x: 0.9, z: 0 });
    expect(out.vx).toBeCloseTo(0);
    expect(out.vz).toBeCloseTo(3);
    expect(out.x).toBeCloseTo(0.9);
  });
});

describe("legacy computeNextPlayerTransform", () => {
  it("uses the corrected basis (D → screen-right)", () => {
    const next = computeNextPlayerTransform({ x: 0, z: 0, heading: 0 }, input({ moveX: 1 }), 0.5, 0);
    expect(next.x).toBeLessThan(0);
  });
  it("does not move without input", () => {
    const cur = { x: 1, z: 2, heading: 0.3 };
    expect(computeNextPlayerTransform(cur, emptyInputState(), 1 / 60)).toEqual(cur);
  });
});

describe("ground following (kerbs, slopes, ledges)", () => {
  it("steps up onto a 12 cm kerb without jumping", () => {
    const s = stepLocomotion(createLocomotionState(), input({ moveY: 1 }), 1 / 120, 0, { groundY: 0.12 }).state;
    expect(s.y).toBeCloseTo(0.12);
    expect(s.grounded).toBe(true);
  });
  it("does not climb a ledge taller than MAX_STEP_UP", () => {
    const s = stepLocomotion(createLocomotionState(), input({ moveY: 1 }), 1 / 120, 0, { groundY: 1.2 }).state;
    expect(s.y).toBe(0);
  });
  it("falls off a ledge and lands on the lower ground", () => {
    let s: LocomotionState = { ...createLocomotionState(), y: 2 };
    let impact = 0;
    for (let i = 0; i < 240; i++) {
      const r = stepLocomotion(s, input({}), 1 / 120, 0, { groundY: 0 });
      s = r.state;
      impact = Math.max(impact, r.landedImpact);
    }
    expect(s.y).toBe(0);
    expect(s.grounded).toBe(true);
    expect(impact).toBeGreaterThan(5);
  });
});
