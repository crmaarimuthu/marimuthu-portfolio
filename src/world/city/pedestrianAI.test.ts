import { describe, expect, it } from "vitest";
import { PedestrianSim, THREAT_HORIZON_S, buildPedestrianNetwork, crossingClear, vehicleThreat } from "./pedestrianAI";
import { CITY_CROSSWALKS, CITY_ROADS, CITY_SIDEWALKS } from "./cityLayout";

const onRoad = (x: number, z: number) => CITY_ROADS.some((r) => x > r.bounds.minX + 0.05 && x < r.bounds.maxX - 0.05 && z > r.bounds.minZ + 0.05 && z < r.bounds.maxZ - 0.05);
const onSidewalk = (x: number, z: number) => CITY_SIDEWALKS.some((s) => x >= s.minX - 0.05 && x <= s.maxX + 0.05 && z >= s.minZ - 0.05 && z <= s.maxZ + 0.05);

describe("pedestrian network", () => {
  const net = buildPedestrianNetwork();
  it("sidewalk edges stay on sidewalks; crossings sit on the painted zebras", () => {
    for (const e of net.edges) {
      for (let s = 0; s <= e.length; s += 0.5) {
        const i = e.cumulative.findIndex((c) => c >= s);
        const k = Math.max(1, i);
        const a = e.points[k - 1], b = e.points[k];
        const t = (s - e.cumulative[k - 1]) / (e.cumulative[k] - e.cumulative[k - 1] || 1);
        const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
        if (e.crossing) {
          const zebra = CITY_CROSSWALKS.some((c) => (c.axis === "z" ? Math.abs(x - c.x) < 1.5 && Math.abs(z - c.z) < 6.5 : Math.abs(z - c.z) < 1.5 && Math.abs(x - c.x) < 6.5));
          if (onRoad(x, z)) expect(zebra, `${e.id} at (${x},${z})`).toBe(true);
        } else {
          expect(onSidewalk(x, z), `${e.id} at (${x.toFixed(1)},${z.toFixed(1)})`).toBe(true);
          expect(onRoad(x, z), `${e.id} on road at (${x},${z})`).toBe(false);
        }
      }
    }
  });

  it("the graph is connected", () => {
    const seen = new Set(["N1"]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const e of net.edges) {
        if (seen.has(e.a) !== seen.has(e.b)) { seen.add(e.a); seen.add(e.b); grew = true; }
      }
    }
    expect(seen.size).toBe(Object.keys(net.nodes).length);
  });
});

describe("pedestrian simulation", () => {
  it("16 walkers for 4 minutes: only on sidewalks or zebras, no one walks through anyone, everyone gets somewhere", { timeout: 30000 }, () => {
    const sim = new PedestrianSim(16);
    const start = sim.peds.map((p) => sim.pose(p));
    let minDist = Infinity;
    let offPath = 0;
    const dt = 1 / 30;
    for (let t = 0; t < 240; t += dt) {
      sim.step(dt, [], null);
      const poses = sim.peds.map((p) => sim.pose(p));
      for (let i = 0; i < poses.length; i++) {
        const edge = sim.net.edges[sim.peds[i].edge];
        if (!edge.crossing && onRoad(poses[i].x, poses[i].z)) offPath++;
        for (let j = i + 1; j < poses.length; j++) minDist = Math.min(minDist, Math.hypot(poses[i].x - poses[j].x, poses[i].z - poses[j].z));
      }
    }
    expect(offPath).toBe(0);
    expect(minDist).toBeGreaterThan(0.3);
    const moved = sim.peds.filter((p, i) => Math.hypot(sim.pose(p).x - start[i].x, sim.pose(p).z - start[i].z) > 10).length;
    expect(moved).toBeGreaterThanOrEqual(14);
  });

  it("waits at the kerb while a car approaches, then crosses", () => {
    const net = buildPedestrianNetwork();
    const crossing = net.edges.find((e) => e.id === "N1-S1")!;
    const approaching = [{ x: -60, z: 2, vx: 10, vz: 0 }];
    const away = [{ x: -30, z: 2, vx: 10, vz: 0 }];
    expect(crossingClear(crossing, approaching)).toBe(false);
    expect(crossingClear(crossing, away)).toBe(true);
    expect(crossingClear(crossing, [{ x: -44, z: 4, vx: 0, vz: 0 }])).toBe(false);

    const sim = new PedestrianSim(1);
    const p = sim.peds[0];
    p.edge = net.edges.findIndex((e) => e.id === "N1-S1");
    p.from = "N1";
    p.s = 0;
    for (let t = 0; t < 3; t += 1 / 30) sim.step(1 / 30, approaching, null);
    expect(p.waitingToCross).toBe(true);
    expect(p.s).toBe(0);
    for (let t = 0; t < 3; t += 1 / 30) sim.step(1 / 30, [], null);
    expect(p.s).toBeGreaterThan(2);
  });

  it("steps aside for the player standing on the sidewalk", () => {
    const sim = new PedestrianSim(1);
    const p = sim.peds[0];
    p.edge = sim.net.edges.findIndex((e) => e.id === "N1-N2");
    p.from = "N1";
    p.s = 20;
    p.lateral = 0;
    const player = { x: -44 + 24, z: 9.5 };
    let closest = Infinity;
    for (let t = 0; t < 8; t += 1 / 30) {
      sim.step(1 / 30, [], player);
      const q = sim.pose(p);
      closest = Math.min(closest, Math.hypot(q.x - player.x, q.z - player.z));
    }
    expect(closest).toBeGreaterThan(0.45);
  });
});

describe("vehicle threat", () => {
  it("predicts a car heading straight at a walker, and its escape direction", () => {
    const th = vehicleThreat({ x: 0, z: 10 }, { x: 0, z: 0, vx: 0, vz: 10 })!;
    expect(th.t).toBeCloseTo(1, 5);
    expect(th.miss).toBeCloseTo(0, 5);
    expect(Math.hypot(th.away.x, th.away.z)).toBeCloseTo(1, 5);
    const off = vehicleThreat({ x: 1, z: 10 }, { x: 0, z: 0, vx: 0, vz: 10 })!;
    expect(off.away.x).toBeCloseTo(1, 5); // walker is to the +x side: step further to +x
  });
  it("ignores cars that pass wide, recede, crawl, or arrive beyond the horizon", () => {
    expect(vehicleThreat({ x: 4, z: 10 }, { x: 0, z: 0, vx: 0, vz: 10 })).toBeNull();
    expect(vehicleThreat({ x: 0, z: -5 }, { x: 0, z: 0, vx: 0, vz: 10 })).toBeNull();
    expect(vehicleThreat({ x: 0, z: 3 }, { x: 0, z: 0, vx: 0, vz: 1.5 })).toBeNull();
    expect(vehicleThreat({ x: 0, z: 10 * (THREAT_HORIZON_S + 0.5) }, { x: 0, z: 0, vx: 0, vz: 10 })).toBeNull();
  });
});

describe("pedestrian reactions", () => {
  const setup = () => {
    const sim = new PedestrianSim(1);
    const p = sim.peds[0];
    const edgeIndex = sim.net.edges.findIndex((e) => !e.crossing && e.length > 20 && e.halfWidth >= 0.8);
    p.edge = edgeIndex;
    p.from = sim.net.edges[edgeIndex].a;
    p.s = 10;
    p.lateral = 0;
    return { sim, p };
  };

  it("steps aside and hesitates when a car drives along the pavement at it", () => {
    const { sim, p } = setup();
    const here = sim.pose(p);
    // A car 9 m ahead of the walker, coming back along the same line at 8 m/s, slightly to its right.
    const fx = Math.sin(here.heading), fz = Math.cos(here.heading);
    const rx = -fz, rz = fx;
    const car = { x: here.x + fx * 9 + rx * 0.3, z: here.z + fz * 9 + rz * 0.3, vx: -fx * 8, vz: -fz * 8 };
    for (let i = 0; i < 30; i++) sim.step(1 / 60, [car], null);
    expect(sim.alarmedCount()).toBe(1);
    expect(p.lateral).toBeLessThan(-0.3); // the car is on its right: it moves left
    expect(p.speed).toBeLessThan(p.baseSpeed);
  });

  it("stays calm with no traffic, and a horn startles only walkers in range", () => {
    const { sim, p } = setup();
    for (let i = 0; i < 60; i++) sim.step(1 / 60, [], null);
    expect(sim.alarmedCount()).toBe(0);
    const here = sim.pose(p);
    expect(sim.startle(here.x + 40, here.z, 12)).toBe(0);
    expect(sim.startle(here.x + 5, here.z, 12)).toBe(1);
    for (let i = 0; i < 30; i++) sim.step(1 / 60, [], null);
    expect(sim.alarmedCount()).toBe(1);
    expect(p.speed).toBeGreaterThan(p.baseSpeed * 1.1);
    for (let i = 0; i < 120; i++) sim.step(1 / 60, [], null);
    expect(sim.alarmedCount()).toBe(0);
  });

  it("hurries across the road when a car approaches mid-crossing", () => {
    const sim = new PedestrianSim(1);
    const p = sim.peds[0];
    const edgeIndex = sim.net.edges.findIndex((e) => e.crossing);
    const edge = sim.net.edges[edgeIndex];
    p.edge = edgeIndex;
    p.from = edge.a;
    p.s = edge.length * 0.4;
    p.speed = p.baseSpeed;
    const here = sim.pose(p);
    // Car driving along the road (perpendicular to the crossing) towards the walker.
    const fx = Math.sin(here.heading), fz = Math.cos(here.heading);
    const car = { x: here.x - fz * 12, z: here.z + fx * 12, vx: fz * 9, vz: -fx * 9 };
    for (let i = 0; i < 20; i++) sim.step(1 / 60, [car], null);
    expect(sim.alarmedCount()).toBe(1);
    expect(p.speed).toBeGreaterThan(p.baseSpeed * 1.6);
  });
});
