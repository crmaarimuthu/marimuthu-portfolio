import { describe, expect, it } from "vitest";
import {
  LIFECYCLE_TIMING,
  beginEntry,
  beginExit,
  initialLifecycle,
  lifecyclePose,
  stepLifecycle,
  type LifecyclePhase,
  type LifecycleState,
} from "./vehicleLifecycle";

function run(s: LifecycleState, seconds: number, dt = 1 / 60) {
  const phases: LifecyclePhase[] = [];
  const poses = [];
  for (let t = 0; t < seconds; t += dt) {
    const r = stepLifecycle(s, dt);
    s = r.state;
    phases.push(...r.entered);
    poses.push({ phase: s.phase, ...lifecyclePose(s) });
  }
  return { s, phases, poses };
}

describe("vehicle lifecycle", () => {
  it("runs ON_FOOT → APPROACHING → ENTERING → DRIVING for a car", () => {
    const s = beginEntry(initialLifecycle(), "my-car", "car", 1.8);
    expect(s.phase).toBe("APPROACHING");
    const r = run(s, 3);
    expect(r.phases).toEqual(["ENTERING", "DRIVING"]);
    expect(r.s.phase).toBe("DRIVING");
    expect(r.s.vehicleId).toBe("my-car");
  });

  it("skips APPROACHING when the player already stands at the door", () => {
    expect(beginEntry(initialLifecycle(), "my-car", "car", 0).phase).toBe("ENTERING");
  });

  it("caps the approach walk", () => {
    expect(beginEntry(initialLifecycle(), "my-car", "car", 50).approachSec).toBe(LIFECYCLE_TIMING.maxApproachSec);
  });

  it("keeps the player attached and never teleports: seat and along move continuously", () => {
    const r = run(beginEntry(initialLifecycle(), "v", "car", 1), 3);
    for (let i = 1; i < r.poses.length; i++) {
      expect(Math.abs(r.poses[i].seat - r.poses[i - 1].seat)).toBeLessThan(0.12);
      expect(Math.abs(r.poses[i].along - r.poses[i - 1].along)).toBeLessThan(0.12);
    }
    const entering = r.poses.filter((p) => p.phase === "ENTERING");
    expect(entering.every((p) => p.attached && !p.controls)).toBe(true);
  });

  it("opens the door before sitting and closes it after", () => {
    const r = run(beginEntry(initialLifecycle(), "v", "car", 0), 2);
    const entering = r.poses.filter((p) => p.phase === "ENTERING");
    const fullyOpen = entering.findIndex((p) => p.door > 0.99);
    const seated = entering.findIndex((p) => p.seat > 0.99);
    expect(fullyOpen).toBeGreaterThan(0);
    expect(seated).toBeGreaterThan(fullyOpen);
    expect(entering[entering.length - 1].door).toBeLessThan(0.05);
  });

  it("gives vehicle controls only while DRIVING", () => {
    const r = run(beginEntry(initialLifecycle(), "v", "car", 1), 3);
    for (const p of r.poses) expect(p.controls).toBe(p.phase === "DRIVING");
  });

  it("exits in reverse: DRIVING → EXITING → ON_FOOT", () => {
    const driving = run(beginEntry(initialLifecycle(), "v", "car", 0), 2).s;
    const exiting = beginExit(driving);
    expect(exiting.phase).toBe("EXITING");
    expect(lifecyclePose(exiting).seat).toBeCloseTo(1, 5);
    const r = run(exiting, 2);
    expect(r.phases).toEqual(["ON_FOOT"]);
    expect(r.s.vehicleId).toBeNull();
    const last = r.poses.filter((p) => p.phase === "EXITING").pop()!;
    expect(last.seat).toBeLessThan(0.05);
  });

  it("motorcycles mount without a door", () => {
    const r = run(beginEntry(initialLifecycle(), "my-bike", "bike", 0), 1.5);
    expect(r.s.phase).toBe("DRIVING");
    expect(r.poses.every((p) => p.door === 0)).toBe(true);
    expect(r.poses.filter((p) => p.phase === "ENTERING").some((p) => p.seat > 0.3 && p.seat < 0.7)).toBe(true);
  });

  it("ignores entry while busy and exit unless driving", () => {
    const approaching = beginEntry(initialLifecycle(), "a", "car", 2);
    expect(beginEntry(approaching, "b", "car", 1)).toBe(approaching);
    expect(beginExit(approaching)).toBe(approaching);
  });

  it("a single long frame cannot skip DRIVING", () => {
    const r = stepLifecycle(beginEntry(initialLifecycle(), "v", "car", 2), 10);
    expect(r.state.phase).toBe("DRIVING");
    expect(r.entered).toEqual(["ENTERING", "DRIVING"]);
  });
});
