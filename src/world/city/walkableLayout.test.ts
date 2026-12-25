import { describe, expect, it } from "vitest";
import { WALKABLE_PROPERTIES, WALKABLE_WALLS, isInsideWalkableInterior, isNearPropertyEntrance, isInsideProperty, setPropertyDoorTravel } from "./walkableLayout";

describe("walkable interiors", () => {
  it("provides unique property IDs and unique active collision objects", () => {
    expect(new Set(WALKABLE_PROPERTIES.map(p => p.id)).size).toBe(WALKABLE_PROPERTIES.length);
    expect(new Set(WALKABLE_WALLS.map(w => w.id)).size).toBe(WALKABLE_WALLS.length);
    expect(WALKABLE_WALLS.length).toBe(WALKABLE_PROPERTIES.length * 8);
  });
  it("does not overlap plots and detects occupied interiors", () => {
    for (const a of WALKABLE_PROPERTIES) {
      expect(isInsideWalkableInterior(a.x, a.z)).toBe(true);
      expect(isNearPropertyEntrance(a.id,a.x,a.z-6)).toBe(true);
      expect(isInsideProperty(a.id,a.x,a.z)).toBe(true);
      for (const b of WALKABLE_PROPERTIES) if (a!==b) expect(Math.hypot(a.x-b.x,a.z-b.z)).toBeGreaterThan(15);
    }
    expect(isInsideWalkableInterior(0,0)).toBe(false);
  });
  it("opens only the selected physical doorway after sufficient travel", () => {
    const a = WALKABLE_PROPERTIES[0], b = WALKABLE_PROPERTIES[1];
    const gateA = WALKABLE_WALLS.find(w => w.id === a.id + "-entrance")!;
    const gateB = WALKABLE_WALLS.find(w => w.id === b.id + "-entrance")!;
    setPropertyDoorTravel(a.id, 0);
    setPropertyDoorTravel(b.id, 0);
    expect(gateA.active).toBe(true);
    setPropertyDoorTravel(a.id, 1.5);
    expect(gateA.active).toBe(false);
    expect(gateB.active).toBe(true);
    setPropertyDoorTravel(a.id, 0);
    expect(gateA.active).toBe(true);
  });
});
