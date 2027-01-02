/**
 * Player ↔ vehicle lifecycle:
 *
 *   ON_FOOT → APPROACHING → ENTERING → DRIVING → EXITING → ON_FOOT
 *
 * Pure and frame-rate independent: `stepLifecycle` advances time and
 * phases, and `lifecyclePose` says where the player is and how far each
 * motion has gone. CityVehicles owns one state; PlayerCapsule and
 * PersonAvatar read the published pose.
 *
 * Before this, E swapped a store flag in one frame: the player was hidden
 * (not seated), nothing sat in the car or on the motorcycle, and the exit
 * was a teleport. Every phase now keeps the player visible and placed.
 *
 * The motions are procedural: a door swing and a blend into a seated pose
 * solved by two-bone IK on the licensed rig (PersonAvatar). There is no
 * captured enter/exit clip.
 */

export type LifecyclePhase = "ON_FOOT" | "APPROACHING" | "ENTERING" | "DRIVING" | "EXITING";
export type SeatKind = "car" | "bike";

export interface LifecycleState {
  phase: LifecyclePhase;
  vehicleId: string | null;
  kind: SeatKind;
  /** Seconds spent in the current phase. */
  t: number;
  /** APPROACHING: walk time to the mount point. */
  approachSec: number;
}

/** Phase timings, seconds. Car: door opens, the driver sits, the door closes. */
export const LIFECYCLE_TIMING = {
  /** Long enough to walk round a 6.6 m truck from its tailgate (≈6 m) at a brisk pace. */
  maxApproachSec: 2.6,
  approachSpeed: 1.8,
  car: { doorOpen: 0.32, seat: 0.62, doorClose: 0.3 },
  /** Motorcycle: swing a leg over and settle (no door). */
  bike: { mount: 0.75 },
} as const;

export function initialLifecycle(): LifecycleState {
  return { phase: "ON_FOOT", vehicleId: null, kind: "car", t: 0, approachSec: 0 };
}

export function phaseDuration(s: LifecycleState): number {
  const car = LIFECYCLE_TIMING.car;
  switch (s.phase) {
    case "APPROACHING": return s.approachSec;
    case "ENTERING":
    case "EXITING": return s.kind === "bike" ? LIFECYCLE_TIMING.bike.mount : car.doorOpen + car.seat + car.doorClose;
    default: return Infinity;
  }
}

/** Start walking to a vehicle's mount point, `distance` metres away. */
export function beginEntry(s: LifecycleState, vehicleId: string, kind: SeatKind, distance: number): LifecycleState {
  if (s.phase !== "ON_FOOT") return s;
  const approachSec = Math.min(LIFECYCLE_TIMING.maxApproachSec, Math.max(0, distance) / LIFECYCLE_TIMING.approachSpeed);
  return { phase: approachSec > 0.05 ? "APPROACHING" : "ENTERING", vehicleId, kind, t: 0, approachSec };
}

export function beginExit(s: LifecycleState): LifecycleState {
  if (s.phase !== "DRIVING") return s;
  return { ...s, phase: "EXITING", t: 0 };
}

export interface LifecycleTransition {
  state: LifecycleState;
  /** Phases entered during this step, in order (for store updates and events). */
  entered: LifecyclePhase[];
}

export function stepLifecycle(s: LifecycleState, dt: number): LifecycleTransition {
  const entered: LifecyclePhase[] = [];
  if (!(dt > 0) || s.phase === "ON_FOOT" || s.phase === "DRIVING") return { state: s, entered };
  let next: LifecycleState = { ...s, t: s.t + dt };
  // Carry leftover time across phase ends so a long frame cannot stall a phase.
  for (let guard = 0; guard < 4; guard++) {
    const d = phaseDuration(next);
    if (next.t < d) break;
    const rest = next.t - d;
    if (next.phase === "APPROACHING") next = { ...next, phase: "ENTERING", t: rest };
    else if (next.phase === "ENTERING") { next = { ...next, phase: "DRIVING", t: 0 }; entered.push("DRIVING"); break; }
    else if (next.phase === "EXITING") { next = { ...initialLifecycle(), kind: next.kind }; entered.push("ON_FOOT"); break; }
    entered.push(next.phase);
  }
  return { state: next, entered };
}

export interface LifecyclePose {
  /** 0 standing → 1 seated (IK weight and hip drop). */
  seat: number;
  /** Driver door, 0 closed → 1 open. */
  door: number;
  /** Player root from the mount point (0) to the seat (1), vehicle space. */
  along: number;
  /** APPROACHING: 0 at the start point → 1 at the mount point. */
  approach: number;
  /** The player walks (locomotion clip) during this phase. */
  walking: boolean;
  /** Vehicle throttle/steer/brake are live only while DRIVING. */
  controls: boolean;
  /** The player is attached to the vehicle (ENTERING, DRIVING, EXITING). */
  attached: boolean;
}

const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

export function lifecyclePose(s: LifecycleState): LifecyclePose {
  const base: LifecyclePose = { seat: 0, door: 0, along: 0, approach: 0, walking: false, controls: false, attached: false };
  switch (s.phase) {
    case "ON_FOOT": return base;
    case "APPROACHING":
      return { ...base, approach: s.approachSec > 0 ? Math.min(1, s.t / s.approachSec) : 1, walking: true };
    case "DRIVING": return { ...base, seat: 1, along: 1, controls: true, attached: true };
    case "ENTERING":
    case "EXITING": {
      // EXITING plays ENTERING backwards.
      const d = phaseDuration(s);
      const u = s.phase === "ENTERING" ? Math.min(s.t, d) : Math.max(0, d - s.t);
      if (s.kind === "bike") {
        const k = smooth(u / LIFECYCLE_TIMING.bike.mount);
        return { ...base, seat: k, along: k, attached: true };
      }
      const c = LIFECYCLE_TIMING.car;
      const door = u < c.doorOpen ? smooth(u / c.doorOpen) : u < c.doorOpen + c.seat ? 1 : 1 - smooth((u - c.doorOpen - c.seat) / c.doorClose);
      const seat = smooth((u - c.doorOpen) / c.seat);
      return { ...base, seat, along: seat, door, attached: true };
    }
  }
}
