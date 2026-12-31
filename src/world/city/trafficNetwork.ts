import type { TrafficAxis } from "./trafficFlow";

/**
 * Directed lane graph for the city's road grid (cityLayout.ts CITY_ROADS),
 * right-hand traffic. Pure data + geometry, no three.js.
 *
 *   nodes   = road-centreline intersections
 *   lanes   = one per direction per road edge, 2 m right of the centreline,
 *             trimmed to stop lines at the intersection boxes
 *   turns   = curved connectors (quadratic Bézier) through an intersection
 *             from each incoming lane to each outgoing lane (no U-turns)
 *
 * Heading convention (project-wide): forward = (sin h, cos h); the right
 * of a direction (dx, dz) is (−dz, dx).
 */
export interface Vec2 { x: number; z: number }

export interface TrafficNode extends Vec2 {
  id: string;
  /** Intersection controlled by the shared signal phases (StreetLife lamps). */
  signalised: boolean;
}

export interface TrafficSegment {
  id: string;
  kind: "lane" | "turn";
  from: string;
  to: string;
  points: Vec2[];
  /** Cumulative distance at each point. */
  cumulative: number[];
  length: number;
  /** Lanes only: signal axis, and whether the lane ends at a stop line. */
  axis?: TrafficAxis;
  stopLine?: boolean;
  /** Turns only: incoming lane id, and turn direction. */
  incoming?: string;
  turn?: "left" | "right" | "straight";
  /** Segments that may follow this one. */
  next: string[];
  speedLimit: number;
}

export const ROAD_HALF_WIDTH = 4;
export const LANE_OFFSET = 2;

const NODE_POINTS: Array<[string, number, number, boolean]> = [
  ["sw", -52, -52, false],
  ["se", 52, -52, false],
  ["w", -52, 4, true],
  ["e", 52, 4, true],
  ["nw", -52, 52, true],
  ["ne", 52, 52, true],
];
const EDGES: Array<[string, string]> = [
  ["sw", "se"], ["w", "e"], ["nw", "ne"],
  ["sw", "w"], ["w", "nw"], ["se", "e"], ["e", "ne"],
];

function withCumulative(points: Vec2[]): { cumulative: number[]; length: number } {
  const cumulative = [0];
  for (let i = 1; i < points.length; i++) {
    cumulative.push(cumulative[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z));
  }
  return { cumulative, length: cumulative[cumulative.length - 1] };
}

function norm(x: number, z: number): Vec2 {
  const l = Math.hypot(x, z) || 1;
  return { x: x / l, z: z / l };
}

export interface TrafficNetwork {
  nodes: Map<string, TrafficNode>;
  segments: Map<string, TrafficSegment>;
  lanes: TrafficSegment[];
}

export function buildTrafficNetwork(): TrafficNetwork {
  const nodes = new Map<string, TrafficNode>(NODE_POINTS.map(([id, x, z, s]) => [id, { id, x, z, signalised: s }]));
  const segments = new Map<string, TrafficSegment>();
  const lanes: TrafficSegment[] = [];

  for (const [a, b] of EDGES) {
    for (const [from, to] of [[a, b], [b, a]] as const) {
      const A = nodes.get(from)!;
      const B = nodes.get(to)!;
      const d = norm(B.x - A.x, B.z - A.z);
      const r = { x: -d.z, z: d.x };
      const start = { x: A.x + d.x * ROAD_HALF_WIDTH + r.x * LANE_OFFSET, z: A.z + d.z * ROAD_HALF_WIDTH + r.z * LANE_OFFSET };
      const end = { x: B.x - d.x * ROAD_HALF_WIDTH + r.x * LANE_OFFSET, z: B.z - d.z * ROAD_HALF_WIDTH + r.z * LANE_OFFSET };
      const points = [start, end];
      const lane: TrafficSegment = {
        id: `${from}>${to}`,
        kind: "lane",
        from,
        to,
        points,
        ...withCumulative(points),
        axis: Math.abs(d.x) > Math.abs(d.z) ? "horizontal" : "vertical",
        stopLine: B.signalised,
        next: [],
        speedLimit: 11,
      };
      segments.set(lane.id, lane);
      lanes.push(lane);
    }
  }

  // Turn connectors through each node.
  for (const lane of lanes) {
    const node = nodes.get(lane.to)!;
    const dIn = norm(lane.points[1].x - lane.points[0].x, lane.points[1].z - lane.points[0].z);
    const outs = lanes.filter((l) => l.from === lane.to && l.to !== lane.from);
    for (const out of outs) {
      const dOut = norm(out.points[1].x - out.points[0].x, out.points[1].z - out.points[0].z);
      const p0 = lane.points[1];
      const p2 = out.points[0];
      const cross = dIn.x * dOut.z - dIn.z * dOut.x;
      // Line intersection p0 + dIn*t = p2 − dOut*u gives the Bézier control point.
      let ctrl: Vec2 = { x: (p0.x + p2.x) / 2, z: (p0.z + p2.z) / 2 };
      if (Math.abs(cross) > 1e-6) {
        const t = ((p2.x - p0.x) * dOut.z - (p2.z - p0.z) * dOut.x) / cross;
        ctrl = { x: p0.x + dIn.x * t, z: p0.z + dIn.z * t };
      }
      const points: Vec2[] = [];
      const steps = Math.abs(cross) > 1e-6 ? 10 : 2;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const u = 1 - t;
        points.push({ x: u * u * p0.x + 2 * u * t * ctrl.x + t * t * p2.x, z: u * u * p0.z + 2 * u * t * ctrl.z + t * t * p2.z });
      }
      // Sign of the 2D cross product in this frame: right turns have cross > 0
      // (forward +Z turning to −X: (0,1)×(−1,0) = 0·0 − 1·(−1) = 1).
      const turn = Math.abs(cross) < 1e-6 ? "straight" : cross > 0 ? "right" : "left";
      const seg: TrafficSegment = {
        id: `${lane.id}~${out.id}`,
        kind: "turn",
        from: lane.to,
        to: lane.to,
        points,
        ...withCumulative(points),
        incoming: lane.id,
        turn,
        next: [out.id],
        speedLimit: turn === "straight" ? 10 : turn === "right" ? 5.5 : 6.5,
      };
      segments.set(seg.id, seg);
      lane.next.push(seg.id);
    }
    void node;
  }
  return { nodes, segments, lanes };
}

export interface SegmentPose { x: number; z: number; heading: number }

/** Position and heading at distance `s` along a segment (clamped). */
export function poseOnSegment(seg: TrafficSegment, s: number): SegmentPose {
  const d = Math.max(0, Math.min(seg.length, s));
  let i = 1;
  while (i < seg.points.length - 1 && seg.cumulative[i] < d) i++;
  const a = seg.points[i - 1];
  const b = seg.points[i];
  const span = seg.cumulative[i] - seg.cumulative[i - 1] || 1;
  const t = (d - seg.cumulative[i - 1]) / span;
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, heading: Math.atan2(b.x - a.x, b.z - a.z) };
}

function segmentsCross(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const o = (p: Vec2, q: Vec2, r: Vec2) => (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x);
  const d1 = o(c, d, a), d2 = o(c, d, b), d3 = o(a, b, c), d4 = o(a, b, d);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

/**
 * Two turn connectors at one node conflict when they feed the same exit
 * lane or their paths cross. Opposing straights and opposing right turns
 * do not conflict; a left turn conflicts with oncoming straight traffic.
 */
export function turnsConflict(a: TrafficSegment, b: TrafficSegment): boolean {
  if (a.kind !== "turn" || b.kind !== "turn" || a.from !== b.from || a.id === b.id) return false;
  if (a.incoming === b.incoming) return false;
  if (a.next[0] === b.next[0]) return true;
  for (let i = 1; i < a.points.length; i++) {
    for (let j = 1; j < b.points.length; j++) {
      if (segmentsCross(a.points[i - 1], a.points[i], b.points[j - 1], b.points[j])) return true;
    }
  }
  return false;
}

/** Conflict lists for every turn, computed once. */
export function buildConflicts(net: TrafficNetwork): Map<string, string[]> {
  const turns = [...net.segments.values()].filter((s) => s.kind === "turn");
  const out = new Map<string, string[]>();
  for (const t of turns) out.set(t.id, turns.filter((u) => turnsConflict(t, u)).map((u) => u.id));
  return out;
}
