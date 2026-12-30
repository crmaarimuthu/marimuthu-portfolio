import { describe, expect, it } from "vitest";
import { CITY_BUILDINGS, CITY_ROADS } from "@/world/city/cityLayout";
import { buildRoadMarkings } from "@/world/city/roadMarkings";
import { buildTreeInstances } from "@/world/environment/vegetationLayout";
import { nightFactor, sunElevation } from "@/world/environment/solar";
import {
  BEACH_START_Z, KERB_HEIGHT, PLATEAU_HALF_X, SEA_WALL_Z, WATER_LEVEL,
  groundHeightAt, seabedY, terrainHeight,
} from "@/world/terrain/terrain";

const onRoad = (x: number, z: number, pad = 0.5) =>
  CITY_ROADS.some((r) => x >= r.bounds.minX - pad && x <= r.bounds.maxX + pad && z >= r.bounds.minZ - pad && z <= r.bounds.maxZ + pad);

describe("terrain", () => {
  it("keeps the city plateau flat at y = 0", () => {
    for (const [x, z] of [[0, 0], [-100, -100], [140, 60], [-52, 4]]) {
      expect(terrainHeight(x, z)).toBe(0);
    }
  });

  it("rises into hills outside the plateau and stays finite", () => {
    expect(terrainHeight(PLATEAU_HALF_X + 120, -40)).toBeGreaterThan(3);
    expect(Number.isFinite(terrainHeight(1400, -1400))).toBe(true);
    expect(terrainHeight(NaN, 0)).toBe(0);
  });

  it("slopes the beach down below the waterline before the sea wall", () => {
    expect(seabedY(BEACH_START_Z)).toBe(0);
    expect(seabedY(SEA_WALL_Z)).toBeLessThan(0);
    expect(seabedY(SEA_WALL_Z + 30)).toBeLessThan(WATER_LEVEL);
    // Monotonic: deeper further out.
    expect(seabedY(200)).toBeLessThan(seabedY(150));
  });

  it("raises the walkable height on kerbs only", () => {
    expect(groundHeightAt(0, 4)).toBe(0); // main road
    const kerb = [-20, 9.5];
    expect(groundHeightAt(kerb[0], kerb[1]) - terrainHeight(kerb[0], kerb[1])).toBeCloseTo(KERB_HEIGHT);
  });
});

describe("vegetation layout", () => {
  it("is deterministic", () => {
    expect(buildTreeInstances(0.65)).toEqual(buildTreeInstances(0.65));
  });

  it("thins with lower density", () => {
    expect(buildTreeInstances(0.35).length).toBeLessThan(buildTreeInstances(1).length);
  });

  it("places no forest or palm tree on a road, in a building or in the sea", () => {
    const trees = buildTreeInstances(1).filter((t) => t.species !== "broadleaf" || Math.abs(t.x) > PLATEAU_HALF_X);
    const violations: string[] = [];
    for (const t of trees) {
      if (onRoad(t.x, t.z, 0)) violations.push(`${t.species} on road at ${t.x},${t.z}`);
      if (t.z >= SEA_WALL_Z) violations.push(`${t.species} in sea at ${t.x},${t.z}`);
      for (const b of CITY_BUILDINGS) {
        if (Math.hypot(t.x - b.x, t.z - b.z) <= 3) violations.push(`${t.species} inside ${b.id}`);
      }
    }
    expect(trees.length).toBeGreaterThan(100);
    expect(violations).toEqual([]);
  });

  it("sits every tree on the terrain", () => {
    for (const t of buildTreeInstances(0.65)) expect(t.y).toBeCloseTo(terrainHeight(t.x, t.z), 5);
  });
});

describe("road markings", () => {
  const quads = buildRoadMarkings();

  it("produces dashes, edge lines and crosswalks", () => {
    expect(quads.filter((q) => q.yellow).length).toBeGreaterThan(20);
    expect(quads.filter((q) => !q.yellow).length).toBeGreaterThan(50);
  });

  it("paints only on the road surface", () => {
    for (const q of quads) expect(onRoad(q.x, q.z), `${q.x},${q.z}`).toBe(true);
  });

  it("leaves intersections free of centre dashes", () => {
    const inBoth = (x: number, z: number) => CITY_ROADS.filter((r) =>
      x >= r.bounds.minX && x <= r.bounds.maxX && z >= r.bounds.minZ && z <= r.bounds.maxZ).length > 1;
    for (const q of quads.filter((m) => m.yellow)) expect(inBoth(q.x, q.z)).toBe(false);
  });
});

describe("solar cycle", () => {
  it("has day at noon and night at midnight", () => {
    expect(sunElevation(12.5)).toBeGreaterThan(1);
    expect(nightFactor(12.5)).toBe(0);
    expect(nightFactor(0.5)).toBe(1);
  });
});
