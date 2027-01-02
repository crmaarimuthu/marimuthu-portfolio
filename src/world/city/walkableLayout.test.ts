import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { EXTERIOR_PROPS, INTERIOR_PROPS, CEILING_FIXTURES, FURNITURE_FOOTPRINTS, WALKABLE_PROPERTIES, WALKABLE_WALLS, isInsideWalkableInterior, isNearPropertyEntrance, isInsideProperty, setPropertyDoorTravel, type Footprint } from "./walkableLayout";

const overlaps = (f: Footprint, minX: number, maxX: number, minZ: number, maxZ: number) =>
  f.x + f.w / 2 > minX && f.x - f.w / 2 < maxX && f.z + f.d / 2 > minZ && f.z - f.d / 2 < maxZ;

describe("walkable interiors", () => {
  it("provides unique property IDs and unique active collision objects", () => {
    expect(new Set(WALKABLE_PROPERTIES.map(p => p.id)).size).toBe(WALKABLE_PROPERTIES.length);
    expect(new Set(WALKABLE_WALLS.map(w => w.id)).size).toBe(WALKABLE_WALLS.length);
    // 5 structural walls + the entrance gate + one box per furniture footprint.
    const expected = WALKABLE_PROPERTIES.reduce((n, p) => n + 6 + FURNITURE_FOOTPRINTS[p.kind].length, 0);
    expect(WALKABLE_WALLS.length).toBe(expected);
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
  it("keeps furniture inside the room and an accessible route clear", () => {
    for (const kind of ["home", "cafe", "studio"] as const) {
      for (const f of FURNITURE_FOOTPRINTS[kind]) {
        expect(Math.abs(f.x) + f.w / 2).toBeLessThanOrEqual(5.76);
        expect(Math.abs(f.z) + f.d / 2).toBeLessThanOrEqual(4.86);
      }
      // 0.9 m wide route from the doorway to the middle of the room.
      expect(FURNITURE_FOOTPRINTS[kind].filter((f) => overlaps(f, -0.45, 0.45, -4.86, 0))).toEqual([]);
      // 1.5 m wheelchair turning square just inside the door.
      expect(FURNITURE_FOOTPRINTS[kind].filter((f) => overlaps(f, -0.75, 0.75, -4.6, -3.1))).toEqual([]);
      // Fixtures hang inside the room, clear of the walls.
      for (const l of CEILING_FIXTURES[kind]) {
        expect(Math.abs(l.x)).toBeLessThan(5.2);
        expect(Math.abs(l.z)).toBeLessThan(4.4);
      }
    }
  });
  it("preloads every prop the district renders", () => {
    const src = readFileSync("src/world/city/WalkableDistrict.tsx", "utf8");
    const used = new Set([...src.matchAll(/id[=:] ?"([A-Za-z0-9_]+)"/g)].map((m) => m[1]));
    const listed = new Set([...Object.values(INTERIOR_PROPS).flat(), ...EXTERIOR_PROPS]);
    expect(used.size).toBeGreaterThan(20);
    expect([...used].filter((id) => !listed.has(id as never))).toEqual([]);
  });
});
