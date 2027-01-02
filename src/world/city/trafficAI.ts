import { signalAspect } from "./trafficFlow";
import { buildConflicts, buildTrafficNetwork, poseOnSegment, type TrafficNetwork, type TrafficSegment } from "./trafficNetwork";

/**
 * Ambient traffic on the lane graph (trafficNetwork.ts). Pure simulation,
 * no three.js; TrafficVehicles.tsx renders it. Per car, each step:
 *
 * 1. Leader: the nearest obstacle in a 2.2 m-wide corridor along the car's
 *    path for the next LOOKAHEAD metres: other traffic, the player (on
 *    foot or driving), pedestrians. Cars therefore follow each other and
 *    yield to people and to the player.
 * 2. Stop line: red or amber (when the car can still stop) at a
 *    signalised node acts as a standing obstacle at the lane end.
 * 3. Intersection: a car must reserve its turn before entering. It tries
 *    once it is inside braking distance; a conflicting reserved turn
 *    (crossing path or same exit lane) or a full exit lane keeps it at the
 *    line. Once reserved it is committed and ignores a late amber.
 * 4. Intelligent Driver Model acceleration, integrated with a fixed step.
 *
 * Routes are random at every node (seeded, deterministic) without U-turns.
 *
 * Impatience: a car held up by the player (standing in the lane or parked
 * across it) for HONK_AFTER_S seconds sounds its horn, then again every
 * HONK_REPEAT_S while still blocked. Traffic and pedestrians never cause
 * a honk; queues at lights are normal.
 */
export const HONK_AFTER_S = 2.5;
export const HONK_REPEAT_S = 6;
export interface TrafficHonk { id: string; x: number; z: number }
export interface IdmParams {
  /** Desired time headway, s. */
  T: number;
  /** Max acceleration, m/s². */
  a: number;
  /** Comfortable deceleration, m/s². */
  b: number;
  /** Jam distance, m. */
  s0: number;
  delta: number;
}

export const DEFAULT_IDM: IdmParams = { T: 1.3, a: 1.6, b: 2.4, s0: 2.2, delta: 4 };
const MAX_BRAKE = 9;
const LOOKAHEAD = 42;
const CORRIDOR = 1.15;
const SAMPLE_STEP = 1.5;

/**
 * IDM acceleration. `gap` is bumper-to-bumper distance to the leader
 * (Infinity for free road), `dv` = own speed − leader speed.
 */
export function idmAcceleration(v: number, v0: number, gap: number, dv: number, p: IdmParams = DEFAULT_IDM): number {
  const free = 1 - Math.pow(Math.max(0, v) / Math.max(0.1, v0), p.delta);
  if (!Number.isFinite(gap)) return p.a * free;
  const sStar = p.s0 + Math.max(0, v * p.T + (v * dv) / (2 * Math.sqrt(p.a * p.b)));
  const g = Math.max(0.05, gap);
  return Math.max(-MAX_BRAKE, p.a * (free - (sStar / g) ** 2));
}

export interface TrafficObstacle {
  x: number;
  z: number;
  /** Velocity, m/s (zero for standing people). */
  vx: number;
  vz: number;
  radius: number;
  kind: "car" | "player" | "pedestrian";
  id?: string;
}

export interface TrafficCarState {
  id: string;
  seg: string;
  s: number;
  v: number;
  /** Desired cruise speed multiplier (driver variety). */
  temper: number;
  halfLength: number;
  /** Turn picked for the end of the current lane. */
  plannedTurn: string | null;
  reserved: string | null;
  accel: number;
  /** Seconds spent stopped (for the debug/telemetry hooks). */
  waiting: number;
  /** Seconds the player has kept this car stopped. */
  blockedByPlayer: number;
  /** Time (sim seconds) of this car's last horn. */
  lastHonk: number;
  rng: number;
}

export interface TrafficCarPose { id: string; x: number; z: number; heading: number; speed: number; braking: boolean }

function nextRandom(car: TrafficCarState): number {
  // Mulberry32, per car.
  let t = (car.rng += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export class TrafficSim {
  readonly net: TrafficNetwork;
  readonly conflicts: Map<string, string[]>;
  readonly cars: TrafficCarState[] = [];
  /** Active turn reservations: turn id → car id. */
  readonly reservations = new Map<string, string>();
  time = 0;
  /** Horns sounded during the last step (drained by the renderer for audio). */
  honks: TrafficHonk[] = [];
  /** Total horns since start (debug bridge / browser checks). */
  honkCount = 0;

  constructor(specs: Array<{ id: string; halfLength: number; temper?: number }>, seed = 7, net = buildTrafficNetwork()) {
    this.net = net;
    this.conflicts = buildConflicts(net);
    const lanes = net.lanes;
    // Spread cars over lanes: lane i % lanes, staggered along the lane.
    specs.forEach((spec, i) => {
      const lane = lanes[(i * 5) % lanes.length];
      const slot = Math.floor(i / lanes.length);
      const car: TrafficCarState = {
        id: spec.id,
        seg: lane.id,
        s: Math.min(lane.length * 0.8, 6 + slot * 14 + (i % 3) * 3),
        v: 0,
        temper: spec.temper ?? 0.85 + ((i * 37) % 30) / 100,
        halfLength: spec.halfLength,
        plannedTurn: null,
        reserved: null,
        accel: 0,
        waiting: 0,
        blockedByPlayer: 0,
        lastHonk: -Infinity,
        rng: seed * 1013 + i * 7919,
      };
      car.plannedTurn = this.pickTurn(car, lane);
      this.cars.push(car);
    });
  }

  private pickTurn(car: TrafficCarState, lane: TrafficSegment): string | null {
    if (lane.next.length === 0) return null;
    return lane.next[Math.floor(nextRandom(car) * lane.next.length) % lane.next.length];
  }

  segment(id: string): TrafficSegment {
    return this.net.segments.get(id)!;
  }

  pose(car: TrafficCarState): TrafficCarPose {
    const p = poseOnSegment(this.segment(car.seg), car.s);
    return { id: car.id, x: p.x, z: p.z, heading: p.heading, speed: car.v, braking: car.accel < -1.2 || car.v < 0.3 };
  }

  /** Path samples ahead of the car: distance along path, x, z, direction. */
  private pathAhead(car: TrafficCarState): Array<{ d: number; x: number; z: number; hx: number; hz: number }> {
    const out: Array<{ d: number; x: number; z: number; hx: number; hz: number }> = [];
    let seg = this.segment(car.seg);
    let s = car.s;
    let travelled = 0;
    let planned = car.plannedTurn;
    for (let guard = 0; guard < 4 && travelled < LOOKAHEAD; guard++) {
      while (s <= seg.length && travelled < LOOKAHEAD) {
        const p = poseOnSegment(seg, s);
        out.push({ d: travelled, x: p.x, z: p.z, hx: Math.sin(p.heading), hz: Math.cos(p.heading) });
        s += SAMPLE_STEP;
        travelled += SAMPLE_STEP;
      }
      const nextId = seg.kind === "lane" ? planned : seg.next[0];
      planned = null;
      if (!nextId) break;
      s -= seg.length;
      seg = this.segment(nextId);
    }
    return out;
  }

  /** Nearest obstacle in the corridor ahead: gap (bumper to bumper) and its speed along the path. */
  leader(car: TrafficCarState, obstacles: TrafficObstacle[]): { gap: number; speed: number; kind: TrafficObstacle["kind"] | null } {
    const path = this.pathAhead(car);
    let best = { gap: Infinity, speed: 0, kind: null as TrafficObstacle["kind"] | null };
    for (const o of obstacles) {
      if (o.id === car.id) continue;
      for (let i = 1; i < path.length; i++) {
        const p = path[i];
        if (p.d - car.halfLength - o.radius > best.gap) break;
        const dx = o.x - p.x;
        const dz = o.z - p.z;
        const along = dx * p.hx + dz * p.hz;
        if (Math.abs(along) > SAMPLE_STEP * 0.75) continue;
        const lateral = Math.abs(-dx * p.hz + dz * p.hx);
        if (lateral > CORRIDOR + Math.min(o.radius, 1)) continue;
        const gap = p.d + along - car.halfLength - o.radius;
        if (gap < best.gap) best = { gap, speed: Math.max(0, o.vx * p.hx + o.vz * p.hz), kind: o.kind };
        break;
      }
    }
    return best;
  }

  private turnFree(car: TrafficCarState, turnId: string): boolean {
    for (const other of this.conflicts.get(turnId) ?? []) {
      const holder = this.reservations.get(other);
      if (holder && holder !== car.id) return false;
    }
    // Do not block the box: the exit lane needs room for this car.
    const exit = this.segment(turnId).next[0];
    for (const c of this.cars) {
      if (c.id !== car.id && c.seg === exit && c.s < car.halfLength * 2 + 3) return false;
    }
    return true;
  }

  step(dt: number, external: TrafficObstacle[] = []): void {
    if (!(dt > 0)) return;
    this.time += dt;
    this.honks = [];
    const carObstacles: TrafficObstacle[] = this.cars.map((c) => {
      const p = this.pose(c);
      return { id: c.id, x: p.x, z: p.z, vx: Math.sin(p.heading) * c.v, vz: Math.cos(p.heading) * c.v, radius: c.halfLength * 0.9, kind: "car" as const };
    });
    const obstacles = [...carObstacles, ...external];

    for (const car of this.cars) {
      const seg = this.segment(car.seg);
      const v0 = seg.speedLimit * car.temper;
      const lead = this.leader(car, obstacles);
      let gap = lead.gap;
      let leadSpeed = lead.speed;

      if (seg.kind === "lane" && car.plannedTurn && !car.reserved) {
        const remaining = seg.length - car.s;
        const brakingDistance = (car.v * car.v) / (2 * DEFAULT_IDM.b) + 3;
        let mayGo = true;
        if (seg.stopLine) {
          const aspect = signalAspect(this.time, seg.axis!);
          // Amber: go only if the car cannot stop comfortably anymore.
          if (aspect === "RED" || (aspect === "AMBER" && remaining > brakingDistance - 3)) mayGo = false;
        }
        if (mayGo && remaining < Math.max(9, brakingDistance) && this.turnFree(car, car.plannedTurn)) {
          car.reserved = car.plannedTurn;
          this.reservations.set(car.plannedTurn, car.id);
        } else if (!car.reserved) {
          const lineGap = remaining - 0.6;
          if (lineGap < gap) {
            gap = lineGap;
            leadSpeed = 0;
          }
        }
      }

      const accel = idmAcceleration(car.v, v0, gap, car.v - leadSpeed);
      car.accel = accel;
      car.v = Math.max(0, car.v + accel * dt);
      // Never drive into an obstacle closer than half a metre.
      const advance = Math.min(car.v * dt, Math.max(0, gap - 0.4));
      if (advance < car.v * dt) car.v = Math.min(car.v, advance / dt);
      car.waiting = car.v < 0.2 ? car.waiting + dt : 0;
      car.blockedByPlayer = car.v < 1.5 && lead.kind === "player" && lead.gap < 8 ? car.blockedByPlayer + dt : 0;
      if (car.blockedByPlayer >= HONK_AFTER_S && this.time - car.lastHonk >= HONK_REPEAT_S) {
        car.lastHonk = this.time;
        const p = this.pose(car);
        this.honks.push({ id: car.id, x: p.x, z: p.z });
        this.honkCount++;
      }
      car.s += advance;

      // Segment transitions.
      let current = this.segment(car.seg);
      while (car.s > current.length) {
        car.s -= current.length;
        if (current.kind === "lane") {
          const turn = car.reserved ?? car.plannedTurn ?? current.next[0];
          if (!turn) {
            car.s = current.length;
            break;
          }
          if (!car.reserved) this.reservations.set(turn, car.id);
          car.reserved = turn;
          car.seg = turn;
        } else {
          if (car.reserved) this.reservations.delete(car.reserved);
          car.reserved = null;
          car.seg = current.next[0];
          car.plannedTurn = this.pickTurn(car, this.segment(car.seg));
        }
        current = this.segment(car.seg);
      }
    }
  }
}
