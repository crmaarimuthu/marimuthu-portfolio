import { describe, expect, it } from "vitest";
import type { CollisionWall } from "@/world/office/collision";
import { safeCameraFraction } from "./cameraCollision";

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
});
