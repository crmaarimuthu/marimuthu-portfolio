import { describe, expect, it } from "vitest";
import { setOrientedWall, type CollisionWall } from "@/world/office/collision";
import { clearestBoomYaw, safeCameraFraction, squeezeBoom } from "./cameraCollision";

const wall: CollisionWall = { id: "wall", active: true, bounds: { minX: 2, maxX: 3, minZ: -1, maxZ: 1 } };
describe("safeCameraFraction", () => {
  it("preserves an unobstructed view", () => {
    expect(safeCameraFraction({ x: 0, z: 3 }, { x: 5, z: 3 }, [wall])).toBe(1);
  });
  it("stops the lens before an active wall", () => {
    const fraction = safeCameraFraction({ x: 0, z: 0 }, { x: 5, z: 0 }, [wall], 0.2);
    expect(fraction).toBeGreaterThan(0.25);
    expect(fraction).toBeLessThan(0.36);
  });
  it("ignores inactive walls and starts within walls", () => {
    expect(safeCameraFraction({x: 0,z:0},{x:5,z:0},[{...wall,active:false}])).toBe(1);
    expect(safeCameraFraction({x:2.5,z:0},{x:5,z:0},[wall])).toBe(1);
  });
  it("supports diagonal rays and zero-length/invalid paths", () => {
    expect(safeCameraFraction({x:0,z:-3},{x:5,z:2},[wall])).toBeLessThan(1);
    expect(safeCameraFraction({x:0,z:0},{x:0,z:0},[wall])).toBe(1);
    expect(safeCameraFraction({x:0,z:0},{x:NaN,z:0},[wall])).toBe(1);
  });
  // Regression (live audit): a parked or traffic car behind the player pulled
  // the chase lens inside the driven car, which then disappeared.
  describe("obstacle height", () => {
    const car: CollisionWall = { ...wall, id: "car", height: 1.7 };
    it("passes over an obstacle lower than the boom", () => {
      // Chase boom: pivot 1.6 m, lens 2.9 m; the car roof is at 1.7 m.
      expect(safeCameraFraction({ x: 0, y: 1.6, z: 0 }, { x: 5, y: 2.9, z: 0 }, [car])).toBe(1);
    });
    it("still blocks when the ray dips below the obstacle's top", () => {
      expect(safeCameraFraction({ x: 0, y: 1.0, z: 0 }, { x: 5, y: 1.2, z: 0 }, [car])).toBeLessThan(0.36);
    });
    it("walls without a height block at any height", () => {
      expect(safeCameraFraction({ x: 0, y: 40, z: 0 }, { x: 5, y: 41, z: 0 }, [wall])).toBeLessThan(0.36);
    });
    it("a height of 0 is invisible to the camera", () => {
      expect(safeCameraFraction({ x: 0, y: 1, z: 0 }, { x: 5, y: 1, z: 0 }, [{ ...wall, height: 0 }])).toBe(1);
    });
    it("planar callers (the vehicle sweep) ignore heights", () => {
      expect(safeCameraFraction({ x: 0, z: 0 }, { x: 5, z: 0 }, [car], 0.2)).toBeLessThan(0.36);
    });
  });
});

// Regression (seat shots): after stepping out of a car, the boom ran through
// the car body beside the player and collapsed into their shoulder.
describe("clearestBoomYaw", () => {
  // A car 1.8 m wide, 4.6 m long, centred at x = 0; the player stands on its +X side.
  const car: CollisionWall = { id: "car", active: true, height: 1.7, bounds: { minX: -0.9, maxX: 0.9, minZ: -2.3, maxZ: 2.3 } };
  const pivot = { x: 1.35, y: 1.45, z: 0.4 };
  const pitch = 0.28, distance = 4.2;
  const boom = (yaw: number) => ({ x: pivot.x - Math.sin(yaw) * distance * Math.cos(pitch), y: pivot.y + distance * Math.sin(pitch), z: pivot.z - Math.cos(yaw) * distance * Math.cos(pitch) });
  it("keeps the requested yaw when its boom is clear", () => {
    expect(clearestBoomYaw(pivot, 0, pitch, distance, [])).toBe(0);
  });
  it("swings the camera to the open side of a car beside the player", () => {
    // Facing +X past the car's side would put the lens back over the car (-X).
    const yaw = Math.PI / 2;
    expect(safeCameraFraction(pivot, boom(yaw), [car])).toBeLessThan(0.5);
    const clear = clearestBoomYaw(pivot, yaw, pitch, distance, [car]);
    expect(clear).not.toBe(yaw);
    expect(safeCameraFraction(pivot, boom(clear), [car])).toBeGreaterThanOrEqual(0.98);
    expect(Math.abs(clear - yaw)).toBeLessThanOrEqual(Math.PI);
  });
  it("accounts for the over-the-shoulder offset", () => {
    // Player just outside the car's corner; a boom straight back along the
    // side is clear, but the shoulder offset pushes the lens over the roof.
    const p = { x: 1.15, y: 1.45, z: 2.5 };
    const yaw = 0; // facing +z: boom runs along -z beside the car, right = -x (towards it)
    const clearWithout = clearestBoomYaw(p, yaw, pitch, distance, [car], 0);
    const clearWith = clearestBoomYaw(p, yaw, pitch, distance, [car], 0.32);
    const lens = (yw: number, sh: number) => ({
      x: p.x - Math.cos(yw) * sh - Math.sin(yw) * distance * Math.cos(pitch),
      y: p.y + distance * Math.sin(pitch),
      z: p.z + Math.sin(yw) * sh - Math.cos(yw) * distance * Math.cos(pitch),
    });
    expect(clearWithout).toBe(0);
    expect(safeCameraFraction(p, lens(0, 0.32), [car])).toBeLessThan(0.98);
    expect(safeCameraFraction(p, lens(clearWith, 0.32), [car])).toBeGreaterThanOrEqual(0.98);
  });
  it("returns the longest boom when every direction is blocked", () => {
    const box: CollisionWall[] = [
      { id: "n", active: true, bounds: { minX: -5, maxX: 5, minZ: 3, maxZ: 4 } },
      { id: "s", active: true, bounds: { minX: -5, maxX: 5, minZ: -4, maxZ: -3 } },
      { id: "e", active: true, bounds: { minX: 2, maxX: 3, minZ: -5, maxZ: 5 } },
      { id: "w", active: true, bounds: { minX: -3, maxX: -2, minZ: -5, maxZ: 5 } },
    ];
    const yaw = clearestBoomYaw({ x: 0, y: 1.45, z: 0 }, 0, 0, 4.2, box);
    expect(Number.isFinite(yaw)).toBe(true);
    // Forward/back walls are 3 m away, side walls 2 m: the best boom runs along z.
    expect(Math.abs(Math.cos(yaw))).toBeGreaterThan(0.9);
  });
});

describe("safeCameraFraction with an oriented wall", () => {
  const car: CollisionWall = { id: "car", active: true, height: 1.7, bounds: { minX: 0, maxX: 0, minZ: 0, maxZ: 0 } };
  setOrientedWall(car, 0, 0, 1, 2.3, Math.PI / 4);
  it("passes through the empty corner of the enclosing box", () => {
    // (1.8, -1.8) lies inside the 45° car's AABB but 2.5 m off its body axis.
    const from = { x: 3.5, y: 1.0, z: -0.2 }, to = { x: 0.3, y: 1.0, z: -3.4 };
    expect(safeCameraFraction(from, to, [car])).toBe(1);
  });
  it("still stops at the rotated body", () => {
    // Along the car's length axis: 4.24 m to the centre, the nose (2.3 + 0.18 radius) at t ≈ 0.207, minus the 0.12 m margin.
    const fraction = safeCameraFraction({ x: 3, y: 1.0, z: 3 }, { x: -3, y: 1.0, z: -3 }, [car]);
    expect(fraction).toBeCloseTo(0.207 - 0.12 / Math.hypot(6, 6), 2);
  });
});

// Regression (after-fix audit): the minimum boom pushed the lens through a
// building behind a van reversed against it (camera inside building and van).
describe("squeezeBoom", () => {
  const pivot = { x: 0, y: 1.6, z: 0 };
  const desired = { x: 0, y: 2.9, z: -6.5 };
  it("leaves a clear boom alone", () => {
    const lens = squeezeBoom(pivot, desired, 1, 3.6, 1.2);
    expect(lens).toMatchObject({ x: 0, z: -6.5, focus: 1 });
    expect(lens.y).toBeCloseTo(2.9, 9);
  });
  it("never passes the wall horizontally", () => {
    const lens = squeezeBoom(pivot, desired, 0.15, 3.6, 1.2);
    expect(lens.z).toBeCloseTo(-6.5 * 0.15, 9);
    expect(lens.x).toBe(0);
  });
  it("rises by the shortfall instead, above a van's roof", () => {
    const lens = squeezeBoom(pivot, desired, 0.15, 3.6, 1.2);
    const reach = Math.hypot(6.5 * 0.15, 1.3 * 0.15);
    expect(lens.y).toBeCloseTo(1.6 + 1.3 * 0.15 + (3.6 - reach) * 1.2, 9);
    expect(lens.y).toBeGreaterThan(2.73 + 0.5); // van roof 2.73 m (measured)
  });
  it("fades the shoulder offset out of the look-at point as the boom shortens", () => {
    expect(squeezeBoom(pivot, desired, 0.2, 1.5, 0.9).focus).toBeLessThan(0.5);
    expect(squeezeBoom(pivot, desired, 0.9, 1.5, 0.9).focus).toBe(1);
  });
  it("caps the rise (interior ceilings)", () => {
    const lens = squeezeBoom({ x: 0, y: 1.45, z: 0 }, { x: 0, y: 2.6, z: -4 }, 0.02, 1.5, 0.9, 0.8);
    expect(lens.y).toBeLessThanOrEqual(1.45 + 1.15 * 0.02 + 0.8 + 1e-9);
  });
  it("treats a non-finite fraction as clear", () => {
    expect(squeezeBoom(pivot, desired, Number.NaN, 3.6, 1.2).z).toBeCloseTo(-6.5, 9);
  });
});
