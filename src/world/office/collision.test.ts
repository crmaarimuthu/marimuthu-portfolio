import { describe, expect, it } from "vitest";
import { fromBoxLocal, isPointBlocked, resolveWallCollisions, setOrientedWall, toBoxLocal, type CollisionWall } from "./collision";

const wall: CollisionWall = {
  id: "wall-1",
  bounds: { minX: -1, maxX: 1, minZ: -1, maxZ: 1 },
  active: true,
};

describe("resolveWallCollisions", () => {
  it("leaves a point untouched when far from any wall", () => {
    const result = resolveWallCollisions({ x: 10, z: 10 }, 0.35, [wall]);
    expect(result).toEqual({ x: 10, z: 10 });
  });

  it("pushes the player out along the shortest axis when overlapping a wall edge", () => {
    const result = resolveWallCollisions({ x: 1.1, z: 0 }, 0.35, [wall]);
    expect(result.x).toBeGreaterThan(1.3);
    expect(result.z).toBeCloseTo(0, 5);
  });

  it("ignores inactive (open door) walls", () => {
    const openWall = { ...wall, active: false };
    const result = resolveWallCollisions({ x: 1.1, z: 0 }, 0.35, [openWall]);
    expect(result).toEqual({ x: 1.1, z: 0 });
  });

  it("resolves against multiple walls in sequence", () => {
    const wallB: CollisionWall = {
      id: "wall-2",
      bounds: { minX: 3, maxX: 5, minZ: -1, maxZ: 1 },
      active: true,
    };
    const result = resolveWallCollisions({ x: 1.1, z: 0 }, 0.35, [wall, wallB]);
    // Only overlaps wall (wallB is out of collision range at this radius).
    expect(result.x).toBeGreaterThan(1.3);
  });

  it("keeps the pushed point at exactly the collider radius from the wall edge", () => {
    const result = resolveWallCollisions({ x: 1.1, z: 0 }, 0.35, [wall]);
    expect(result.x - 1).toBeCloseTo(0.35, 5);
  });
});

describe("isPointBlocked", () => {
  it("is false when clear of every wall", () => {
    expect(isPointBlocked({ x: 10, z: 10 }, 0.35, [wall])).toBe(false);
  });

  it("is true when overlapping an active wall", () => {
    expect(isPointBlocked({ x: 1.1, z: 0 }, 0.35, [wall])).toBe(true);
  });

  it("is false when the overlapping wall is inactive", () => {
    expect(isPointBlocked({ x: 1.1, z: 0 }, 0.35, [{ ...wall, active: false }])).toBe(false);
  });
});

describe("oriented walls (parked vehicles)", () => {
  // A car 2 m wide, 4.6 m long at (10, 5), heading 30°.
  const angle = Math.PI / 6;
  const make = (): CollisionWall => { const w: CollisionWall = { id: "car", active: true, bounds: { minX: 0, maxX: 0, minZ: 0, maxZ: 0 } }; setOrientedWall(w, 10, 5, 1, 2.3, angle); return w; };
  it("encloses the rotated footprint in its bounds", () => {
    const w = make();
    for (const [lx, lz] of [[1, 2.3], [-1, 2.3], [1, -2.3], [-1, -2.3]]) {
      const p = fromBoxLocal(w.oriented!, lx, lz);
      expect(p.x).toBeGreaterThanOrEqual(w.bounds.minX - 1e-9);
      expect(p.x).toBeLessThanOrEqual(w.bounds.maxX + 1e-9);
      expect(p.z).toBeGreaterThanOrEqual(w.bounds.minZ - 1e-9);
      expect(p.z).toBeLessThanOrEqual(w.bounds.maxZ + 1e-9);
    }
  });
  it("round-trips box-local coordinates", () => {
    const w = make();
    const p = fromBoxLocal(w.oriented!, 0.4, -1.7);
    const l = toBoxLocal(w.oriented!, p.x, p.z);
    expect(l.x).toBeCloseTo(0.4, 9);
    expect(l.z).toBeCloseTo(-1.7, 9);
    // Local +z is the heading direction (sin a, cos a).
    const nose = fromBoxLocal(w.oriented!, 0, 1);
    expect(nose.x - 10).toBeCloseTo(Math.sin(angle), 9);
    expect(nose.z - 5).toBeCloseTo(Math.cos(angle), 9);
  });
  it("lets the player stand at the door, inside the old axis-aligned box", () => {
    const w = make();
    const door = fromBoxLocal(w.oriented!, 1 + 0.36, 0.3);
    expect(door.x).toBeGreaterThan(w.bounds.minX);
    expect(door.x).toBeLessThan(w.bounds.maxX);
    expect(door.z).toBeGreaterThan(w.bounds.minZ);
    expect(door.z).toBeLessThan(w.bounds.maxZ);
    expect(isPointBlocked(door, 0.35, [w])).toBe(false);
  });
  it("pushes a player out through the nearest rotated face", () => {
    const w = make();
    const inside = fromBoxLocal(w.oriented!, 0.9, 0);
    const out = resolveWallCollisions(inside, 0.35, [w]);
    const l = toBoxLocal(w.oriented!, out.x, out.z);
    expect(l.x).toBeCloseTo(1.35, 6);
    expect(l.z).toBeCloseTo(0, 6);
  });
});
