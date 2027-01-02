/**
 * Pure blend logic for PersonAvatar's locomotion layer (unit-tested in
 * locomotionBlend.test.ts). Speeds are metres per second.
 */

export interface LocomotionWeights {
  idle: number;
  walk: number;
  run: number;
  crouchIdle: number;
  crouchWalk: number;
}

/** Speeds at which each gait's clip is at full weight. */
export const BLEND_WALK_SPEED = 1.6;
export const BLEND_RUN_SPEED = 3.4;
const MOVE_START = 0.15;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/**
 * 1D blend over speed (idle → walk → run) for the standing layer and
 * (crouchIdle → crouchWalk) for the crouched layer, mixed by `crouch`
 * (0 standing … 1 crouched). The weights always sum to 1.
 */
export function locomotionWeights(speed: number, crouch: number, hasRun = true): LocomotionWeights {
  const s = Math.max(0, speed);
  const c = clamp01(crouch);
  const moving = clamp01((s - MOVE_START) / (BLEND_WALK_SPEED * 0.5 - MOVE_START));
  const running = hasRun ? clamp01((s - BLEND_WALK_SPEED) / (BLEND_RUN_SPEED - BLEND_WALK_SPEED)) : 0;
  const stand = 1 - c;
  const crouchMoving = clamp01((s - MOVE_START) / 0.5);
  return {
    idle: stand * (1 - moving),
    walk: stand * moving * (1 - running),
    run: stand * moving * running,
    crouchIdle: c * (1 - crouchMoving),
    crouchWalk: c * crouchMoving,
  };
}

/** Playback rate that keeps the feet planted: actual speed / the clip's captured speed. */
export function strideRate(speed: number, clipSpeed: number, min = 0.6, max = 2.2): number {
  if (!(clipSpeed > 0)) return 1;
  return Math.min(max, Math.max(min, speed / clipSpeed));
}

/**
 * Jump clip time. The capture's flight (takeoff → land) is stretched over
 * the game's ballistic air time; before take-off the last `lead` seconds
 * of the wind-up play, after landing the recovery plays in real time.
 */
export function jumpClipTime(
  phase: "air" | "landed",
  elapsed: number,
  clip: { takeoff: number; land: number; duration: number },
  expectedAir: number,
  lead = 0.08,
): number {
  if (phase === "air") {
    if (elapsed < lead) return clip.takeoff - lead + elapsed;
    const k = Math.min(1, (elapsed - lead) / Math.max(0.05, expectedAir - lead));
    return clip.takeoff + (clip.land - clip.takeoff) * k;
  }
  return Math.min(clip.duration, clip.land + elapsed);
}

/** Air time (s) of a jump launched at `jumpSpeed` under `gravity` (negative). */
export function ballisticAirTime(jumpSpeed: number, gravity: number): number {
  return gravity < 0 ? (2 * jumpSpeed) / -gravity : 0;
}
