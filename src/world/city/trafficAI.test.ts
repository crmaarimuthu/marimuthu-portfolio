import { describe, expect, it } from "vitest";
import { DEFAULT_IDM, TrafficSim, idmAcceleration, HONK_AFTER_S, HONK_REPEAT_S } from "./trafficAI";
import { buildConflicts, buildTrafficNetwork, poseOnSegment, turnsConflict } from "./trafficNetwork";
import { CITY_ROADS } from "./cityLayout";

const inside = (x: number, z: number) =>
  CITY_ROADS.some((r) => x >= r.bounds.minX - 0.01 && x <= r.bounds.maxX + 0.01 && z >= r.bounds.minZ - 0.01 && z <= r.bounds.maxZ + 0.01);

describe("traffic network", () => {
  const net = buildTrafficNetwork();

  it("has two directed lanes per road edge, all on asphalt", () => {
    expect(net.lanes.length).toBe(14);
    for (const seg of net.segments.values()) {
      for (const p of seg.points) expect(inside(p.x, p.z), `${seg.id} (${p.x},${p.z})`).toBe(true);
    }
  });

  it("drives on the right: heading +X on the main road uses the z = 6 lane", () => {
    const east = net.segments.get("w>e")!;
    expect(east.points[0].z).toBeCloseTo(6);
    const west = net.segments.get("e>w")!;
    expect(west.points[0].z).toBeCloseTo(2);
  });

  it("every lane leads somewhere and no turn is a U-turn", () => {
    for (const lane of net.lanes) {
      expect(lane.next.length).toBeGreaterThan(0);
      for (const t of lane.next) {
        const turn = net.segments.get(t)!;
        const exit = net.segments.get(turn.next[0])!;
        expect(exit.to).not.toBe(lane.from);
      }
    }
  });

  it("classifies turns: at the west junction, north->east is a right turn when heading south... and connectors join lane ends", () => {
    // Coming down from nw to w (heading −Z), turning onto w>e (heading +X) is a left turn:
    // forward −Z, right of −Z is +X... so +X is the RIGHT side; check the label matches geometry.
    const t = net.segments.get("nw>w~w>e")!;
    const inLane = net.segments.get("nw>w")!;
    expect(t.points[0]).toEqual(inLane.points[1]);
    const h0 = poseOnSegment(t, 0).heading;
    const h1 = poseOnSegment(t, t.length).heading;
    const dh = Math.atan2(Math.sin(h1 - h0), Math.cos(h1 - h0));
    // Heading decreases when turning right (project convention).
    expect(t.turn).toBe(dh < 0 ? "right" : "left");
  });

  it("conflicts: opposing straights are free, a left turn crosses oncoming straight traffic", () => {
    const conflicts = buildConflicts(net);
    const straightNS = [...net.segments.values()].filter((s) => s.kind === "turn" && s.turn === "straight" && s.from === "w");
    expect(straightNS.length).toBe(2);
    expect(turnsConflict(straightNS[0], straightNS[1])).toBe(false);
    const lefts = [...net.segments.values()].filter((s) => s.kind === "turn" && s.turn === "left" && s.from === "w");
    for (const left of lefts) expect(conflicts.get(left.id)!.length).toBeGreaterThan(0);
  });
});

describe("IDM", () => {
  it("accelerates on a free road and saturates at the desired speed", () => {
    expect(idmAcceleration(0, 10, Infinity, 0)).toBeCloseTo(DEFAULT_IDM.a);
    expect(idmAcceleration(10, 10, Infinity, 0)).toBeCloseTo(0);
  });

  it("brakes hard for a close stopped leader and gently for a far one", () => {
    const close = idmAcceleration(10, 12, 8, 10);
    const far = idmAcceleration(10, 12, 80, 10);
    expect(close).toBeLessThan(-4);
    expect(far).toBeGreaterThan(-2);
  });
});

function runUntil(sim: TrafficSim, seconds: number) {
  const dt = 1 / 60;
  let minGap = Infinity;
  let minSameDirection = Infinity;
  const travelled = new Map(sim.cars.map((c) => [c.id, 0]));
  for (let t = 0; t < seconds; t += dt) {
    sim.step(dt, []);
    const poses = sim.cars.map((c) => sim.pose(c));
    for (const c of sim.cars) travelled.set(c.id, travelled.get(c.id)! + c.v * dt);
    for (let i = 0; i < poses.length; i++) {
      for (let j = i + 1; j < poses.length; j++) {
        const d = Math.hypot(poses[i].x - poses[j].x, poses[i].z - poses[j].z);
        minGap = Math.min(minGap, d);
        const dh = Math.abs(Math.atan2(Math.sin(poses[i].heading - poses[j].heading), Math.cos(poses[i].heading - poses[j].heading)));
        if (dh < 0.3) minSameDirection = Math.min(minSameDirection, d);
      }
    }
  }
  return { minGap, minSameDirection, travelled };
}

describe("traffic simulation", () => {
  it("12 cars drive for 5 minutes without overlapping and keep moving", { timeout: 30000 }, () => {
    const sim = new TrafficSim(Array.from({ length: 12 }, (_, i) => ({ id: `c${i}`, halfLength: 2.3 })));
    const { minGap, minSameDirection, travelled } = runUntil(sim, 300);
    // Cars are 4.6 m long: same-direction centres closer than that overlap.
    expect(minSameDirection).toBeGreaterThan(4.6);
    // Crossing or opposing cars: lanes are 4 m apart, bodies ~2 m wide.
    expect(minGap).toBeGreaterThan(2.5);
    // No gridlock: every car averages more than 2 m/s over 5 minutes.
    for (const [, d] of travelled) expect(d).toBeGreaterThan(600);
    // Reservations never leak: at most one per car.
    expect(sim.reservations.size).toBeLessThanOrEqual(12);
  });

  it("stops for a pedestrian standing in its lane and moves on once the lane is clear", () => {
    const sim = new TrafficSim([{ id: "a", halfLength: 2.3 }]);
    const car = sim.cars[0];
    car.seg = "w>e";
    car.s = 10;
    car.v = 10;
    car.plannedTurn = sim.segment("w>e").next[0];
    const ped = { x: 10, z: 6, vx: 0, vz: 0, radius: 0.4, kind: "pedestrian" as const };
    let blocked = true;
    for (let t = 0; t < 12; t += 1 / 60) sim.step(1 / 60, blocked ? [ped] : []);
    const p = sim.pose(car);
    expect(car.v).toBeLessThan(0.2);
    expect(p.x).toBeLessThan(10 - 2.3 - 0.4);
    expect(10 - p.x).toBeLessThan(8);
    blocked = false;
    for (let t = 0; t < 5; t += 1 / 60) sim.step(1 / 60, []);
    expect(sim.pose(car).x).toBeGreaterThan(12);
  });

  it("honks after the player blocks it for a while, but never at a pedestrian", () => {
    const run = (kind: "player" | "pedestrian", seconds: number) => {
      const sim = new TrafficSim([{ id: "a", halfLength: 2.3 }]);
      const car = sim.cars[0];
      car.seg = "w>e";
      car.s = 10;
      car.v = 8;
      car.plannedTurn = sim.segment("w>e").next[0];
      const blocker = { x: 10, z: 6, vx: 0, vz: 0, radius: 0.45, kind };
      const times: number[] = [];
      for (let t = 0; t < seconds; t += 1 / 60) {
        sim.step(1 / 60, [blocker]);
        if (sim.honks.length) times.push(+sim.time.toFixed(2));
      }
      return { sim, times };
    };
    // The car starts 48 m back at 8 m/s: about 7 s to slow down behind the player.
    const player = run("player", 18);
    expect(player.times.length, JSON.stringify(player.times)).toBe(2);
    // First horn HONK_AFTER_S after it is held below walking pace; the next HONK_REPEAT_S later.
    expect(player.times[0]).toBeGreaterThan(6 + HONK_AFTER_S);
    expect(player.times[0]).toBeLessThan(8 + HONK_AFTER_S);
    expect(player.times[1] - player.times[0]).toBeCloseTo(HONK_REPEAT_S, 1);
    expect(player.sim.honkCount).toBe(2);
    expect(run("pedestrian", 18).times).toEqual([]);
  });

  it("waits at a red signal", () => {
    const sim = new TrafficSim([{ id: "a", halfLength: 2.3 }]);
    const car = sim.cars[0];
    car.seg = "w>e";
    car.s = sim.segment("w>e").length - 30;
    car.v = 8;
    car.plannedTurn = sim.segment("w>e").next[0];
    // Horizontal phase: green for [0, 11) of every 28 s, red from 14 to 28.
    sim.time = 14;
    for (let t = 0; t < 10; t += 1 / 60) sim.step(1 / 60, []);
    expect(car.seg).toBe("w>e");
    expect(car.v).toBeLessThan(0.2);
    expect(sim.segment("w>e").length - car.s).toBeLessThan(3);
    // Next green at t = 28.
    for (let t = 0; t < 8; t += 1 / 60) sim.step(1 / 60, []);
    expect(car.seg).not.toBe("w>e");
  });
});
