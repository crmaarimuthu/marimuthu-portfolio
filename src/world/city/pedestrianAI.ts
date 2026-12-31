/**
 * City pedestrians: a sidewalk graph with zebra crossings
 * (cityLayout.ts CITY_SIDEWALKS / CITY_CROSSWALKS), random routes, gap
 * acceptance before crossing, and local avoidance. Pure, no three.js.
 *
 * - Walkers follow sidewalk edges; at a node they pick a random next edge
 *   (never straight back unless it is a dead end).
 * - Crossing: a walker waits at the kerb until no car is within
 *   CROSS_GAP_M metres and approaching. Traffic yields to anyone in the
 *   lane corridor (trafficAI.ts), so a walker caught mid-road is safe.
 * - Avoidance: neighbours and the player within PERSONAL_SPACE ahead push
 *   the walker sideways (bounded to the sidewalk width) and slow it; a
 *   blocked walker waits instead of walking through.
 */
export interface Vec2 { x: number; z: number }

export interface PedEdge {
  id: string;
  a: string;
  b: string;
  points: Vec2[];
  cumulative: number[];
  length: number;
  crossing: boolean;
  /** Half the walkable width around the centreline. */
  halfWidth: number;
}

const NODES: Record<string, Vec2> = {
  N1: { x: -44, z: 9.5 }, N2: { x: 44, z: 9.5 },
  S1: { x: -44, z: -1.5 }, S2: { x: 44, z: -1.5 },
  M1: { x: -44, z: 46.5 }, M2: { x: 44, z: 46.5 },
  T1: { x: -44, z: 57.5 }, T2: { x: 44, z: 57.5 },
  W1: { x: -46.5, z: 30 }, E1: { x: 46.5, z: 30 },
  W2: { x: -57.5, z: 30 }, E2: { x: 57.5, z: 30 },
};

const EDGE_DEFS: Array<[string, string, Vec2[], boolean]> = [
  ["N1", "N2", [], false],
  ["S1", "S2", [], false],
  ["M1", "M2", [], false],
  ["T1", "T2", [], false],
  ["N1", "W1", [{ x: -46.5, z: 9.5 }], false],
  ["W1", "M1", [{ x: -46.5, z: 46.5 }], false],
  ["N2", "E1", [{ x: 46.5, z: 9.5 }], false],
  ["E1", "M2", [{ x: 46.5, z: 46.5 }], false],
  ["W2", "T1", [{ x: -57.5, z: 57.5 }], false],
  ["E2", "T2", [{ x: 57.5, z: 57.5 }], false],
  // Zebra crossings.
  ["N1", "S1", [], true],
  ["N2", "S2", [], true],
  ["M1", "T1", [], true],
  ["M2", "T2", [], true],
  ["W1", "W2", [], true],
  ["E1", "E2", [], true],
];

function withCumulative(points: Vec2[]) {
  const cumulative = [0];
  for (let i = 1; i < points.length; i++) cumulative.push(cumulative[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z));
  return { cumulative, length: cumulative[cumulative.length - 1] };
}

export function buildPedestrianNetwork(): { nodes: Record<string, Vec2>; edges: PedEdge[] } {
  const edges = EDGE_DEFS.map(([a, b, via, crossing]) => {
    const points = [NODES[a], ...via, NODES[b]];
    return { id: `${a}-${b}`, a, b, points, ...withCumulative(points), crossing, halfWidth: crossing ? 1.2 : 0.9 };
  });
  return { nodes: NODES, edges };
}

export interface PedPose { x: number; z: number; heading: number }

/** Position along an edge walked from `from` (a or b). */
export function poseOnEdge(edge: PedEdge, from: string, s: number, lateral = 0): PedPose {
  const d = Math.max(0, Math.min(edge.length, from === edge.a ? s : edge.length - s));
  let i = 1;
  while (i < edge.points.length - 1 && edge.cumulative[i] < d) i++;
  const p0 = edge.points[i - 1];
  const p1 = edge.points[i];
  const span = edge.cumulative[i] - edge.cumulative[i - 1] || 1;
  const t = (d - edge.cumulative[i - 1]) / span;
  let dx = p1.x - p0.x;
  let dz = p1.z - p0.z;
  if (from !== edge.a) { dx = -dx; dz = -dz; }
  const l = Math.hypot(dx, dz) || 1;
  // Right of travel direction (dx, dz) is (−dz, dx).
  const rx = -dz / l;
  const rz = dx / l;
  return { x: p0.x + (p1.x - p0.x) * t + rx * lateral, z: p0.z + (p1.z - p0.z) * t + rz * lateral, heading: Math.atan2(dx, dz) };
}

export interface PedState {
  id: string;
  edge: number;
  from: string;
  s: number;
  speed: number;
  baseSpeed: number;
  lateral: number;
  /** Waiting at a kerb for a gap. */
  waitingToCross: boolean;
  rng: number;
}

export interface MovingThing { x: number; z: number; vx: number; vz: number }

export const CROSS_GAP_M = 22;
const PERSONAL_SPACE = 1.4;

function rand(p: PedState): number {
  let t = (p.rng += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** True when no car is close to the crossing and closing in (or sitting on it). */
export function crossingClear(edge: PedEdge, cars: MovingThing[]): boolean {
  const mid = { x: (edge.points[0].x + edge.points[edge.points.length - 1].x) / 2, z: (edge.points[0].z + edge.points[edge.points.length - 1].z) / 2 };
  for (const c of cars) {
    const dx = mid.x - c.x;
    const dz = mid.z - c.z;
    const d = Math.hypot(dx, dz);
    if (d < 6) return false;
    if (d > CROSS_GAP_M) continue;
    const closing = (c.vx * dx + c.vz * dz) / (d || 1);
    if (closing > 0.5) return false;
  }
  return true;
}

export class PedestrianSim {
  readonly net = buildPedestrianNetwork();
  readonly peds: PedState[] = [];

  constructor(count: number, seed = 3) {
    const walkable = this.net.edges.map((e, i) => (e.crossing ? -1 : i)).filter((i) => i >= 0);
    for (let i = 0; i < count; i++) {
      const edge = walkable[(i * 3) % walkable.length];
      const e = this.net.edges[edge];
      this.peds.push({
        id: `ped-${i}`,
        edge,
        from: i % 2 === 0 ? e.a : e.b,
        s: (e.length * ((i * 0.37) % 1)),
        speed: 0,
        baseSpeed: 1.25 + ((i * 13) % 7) * 0.06,
        lateral: ((i % 3) - 1) * 0.35,
        waitingToCross: false,
        rng: seed * 977 + i * 131,
      });
    }
  }

  pose(p: PedState): PedPose {
    return poseOnEdge(this.net.edges[p.edge], p.from, p.s, p.lateral);
  }

  private chooseNext(p: PedState, atNode: string): void {
    const options = this.net.edges.map((e, i) => ({ e, i })).filter(({ e, i }) => (e.a === atNode || e.b === atNode) && i !== p.edge);
    const pick = options.length > 0 ? options[Math.floor(rand(p) * options.length) % options.length] : { e: this.net.edges[p.edge], i: p.edge };
    p.edge = pick.i;
    p.from = atNode;
    p.s = 0;
  }

  step(dt: number, cars: MovingThing[], player: Vec2 | null): void {
    if (!(dt > 0)) return;
    const poses = this.peds.map((p) => this.pose(p));
    for (let k = 0; k < this.peds.length; k++) {
      const p = this.peds[k];
      const edge = this.net.edges[p.edge];
      const here = poses[k];
      const fx = Math.sin(here.heading);
      const fz = Math.cos(here.heading);

      if (edge.crossing && p.s < 0.05) {
        p.waitingToCross = !crossingClear(edge, cars);
        if (p.waitingToCross) {
          p.speed = 0;
          continue;
        }
      } else {
        p.waitingToCross = false;
      }

      // Local avoidance against other walkers and the player.
      let push = 0;
      let slow = 1;
      const others: Vec2[] = poses.filter((_, j) => j !== k);
      if (player) others.push(player);
      for (const o of others) {
        const dx = o.x - here.x;
        const dz = o.z - here.z;
        const ahead = dx * fx + dz * fz;
        const side = -dx * fz + dz * fx; // + = to the walker's right
        if (ahead < -0.3 || ahead > PERSONAL_SPACE * 2) continue;
        const dist = Math.hypot(dx, dz);
        if (dist > PERSONAL_SPACE * 1.6) continue;
        // Step away from the side the other person is on.
        push += (side >= 0 ? -1 : 1) * (1 - dist / (PERSONAL_SPACE * 1.6));
        if (ahead > 0 && Math.abs(side) < 0.55) slow = Math.min(slow, Math.max(0, (ahead - 0.6) / PERSONAL_SPACE));
      }
      const targetLateral = Math.max(-edge.halfWidth, Math.min(edge.halfWidth, p.lateral + push * 0.8));
      p.lateral += (targetLateral - p.lateral) * Math.min(1, dt * 3);
      // Drift back toward a personal lane when unobstructed.
      if (push === 0) p.lateral += (((k % 3) - 1) * 0.35 - p.lateral) * Math.min(1, dt * 0.5);

      const targetSpeed = p.baseSpeed * slow * (edge.crossing ? 1.15 : 1);
      p.speed += (targetSpeed - p.speed) * Math.min(1, dt * 4);
      p.s += p.speed * dt;
      if (p.s >= edge.length) {
        const atNode = p.from === edge.a ? edge.b : edge.a;
        const overflow = p.s - edge.length;
        this.chooseNext(p, atNode);
        p.s = this.net.edges[p.edge].crossing ? 0 : overflow;
      }
    }
  }
}
