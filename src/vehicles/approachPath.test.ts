import { describe, expect, it } from "vitest";
import { approachPath, approachPathLength, pointAlongPath } from "./approachPath";
import { footprintDistance, type VehicleFootprint } from "./vehicleReach";

const truck: VehicleFootprint = { id: "delivery", x: 10, z: -4, heading: 0.6, halfWidth: 1.2, halfLength: 3.32 };
const world = (lx: number, lz: number) => {
  const c = Math.cos(truck.heading), s = Math.sin(truck.heading);
  return { x: truck.x + lx * c + lz * s, z: truck.z - lx * s + lz * c };
};
const door = world(1.49, 2.14);

/** The walk never enters the body (sampled every 2 cm). */
function staysOutside(path: { x: number; z: number }[]) {
  const n = Math.ceil(approachPathLength(path) / 0.02);
  for (let i = 0; i <= n; i++) {
    const q = pointAlongPath(path, i / n);
    expect(footprintDistance(q.x, q.z, { ...truck, halfWidth: truck.halfWidth - 0.05, halfLength: truck.halfLength - 0.05 })).toBeGreaterThan(0);
  }
}

describe("approachPath", () => {
  it("walks straight when the door is in view", () => {
    const from = world(3, 1);
    expect(approachPath(from, door, truck)).toEqual([from, door]);
  });

  it("goes round the rear corner from the tailgate", () => {
    const path = approachPath(world(0, -4.5), door, truck);
    expect(path).toHaveLength(3);
    staysOutside(path);
  });

  it("goes round two corners from the far side", () => {
    const path = approachPath(world(-2.2, 0), door, truck);
    expect(path).toHaveLength(4);
    staysOutside(path);
  });

  it("ends at the door", () => {
    const path = approachPath(world(0, 4.4), door, truck);
    const end = pointAlongPath(path, 1);
    expect(end.x).toBeCloseTo(door.x, 9);
    expect(end.z).toBeCloseTo(door.z, 9);
    staysOutside(path);
  });
});

describe("pointAlongPath", () => {
  it("moves at constant speed along an L-shaped path", () => {
    const path = [{ x: 0, z: 0 }, { x: 3, z: 0 }, { x: 3, z: 1 }];
    expect(pointAlongPath(path, 0.5)).toMatchObject({ x: 2, z: 0 });
    const q = pointAlongPath(path, 0.875);
    expect(q.x).toBeCloseTo(3, 9);
    expect(q.z).toBeCloseTo(0.5, 9);
    expect(q.heading).toBeCloseTo(0, 9);
  });
});
