/**
 * Single source of truth for converting screen-relative input into world
 * directions.
 *
 * World frame (three.js, right-handed, +Y up). A yaw/heading `h` faces
 * forward = (sin h, 0, cos h). The camera orbit sits *behind* the player
 * at the same yaw, so at yaw 0 the camera looks down +Z.
 *
 * The screen-right vector of a camera looking along `forward` with +Y up
 * is forward × up = (-cos h, 0, sin h). At yaw 0 that is −X, NOT +X.
 *
 * History: the original movement code used `yaw + atan2(moveX, moveY)`,
 * which maps D (moveX = +1) to +X — screen-LEFT — mirroring A/D on foot
 * and in vehicles since the first commit. Every gameplay system must use
 * these helpers instead of re-deriving the basis.
 */
export interface Vec2 {
  x: number;
  z: number;
}

export function forwardVector(yaw: number): Vec2 {
  return { x: Math.sin(yaw), z: Math.cos(yaw) };
}

export function rightVector(yaw: number): Vec2 {
  return { x: -Math.cos(yaw), z: Math.sin(yaw) };
}

/**
 * World-space movement direction for screen-relative input.
 * The result's length equals the input magnitude (≤ 1 for normalized input).
 */
export function cameraRelativeDirection(moveX: number, moveY: number, cameraYaw: number): Vec2 {
  if (!Number.isFinite(moveX) || !Number.isFinite(moveY) || !Number.isFinite(cameraYaw)) return { x: 0, z: 0 };
  const f = forwardVector(cameraYaw);
  const r = rightVector(cameraYaw);
  return { x: f.x * moveY + r.x * moveX, z: f.z * moveY + r.z * moveX };
}

/** Heading that faces along a world direction (inverse of forwardVector). */
export function headingOf(direction: Vec2): number {
  return Math.atan2(direction.x, direction.z);
}

/** Signed shortest angular difference target − current, in (−π, π]. */
export function angleDelta(current: number, target: number): number {
  return Math.atan2(Math.sin(target - current), Math.cos(target - current));
}

/** Frame-rate independent exponential approach toward a target angle. */
export function dampAngle(current: number, target: number, rate: number, dt: number): number {
  const t = 1 - Math.exp(-rate * dt);
  return current + angleDelta(current, target) * t;
}

/** Normalize an angle into (−π, π]. */
export function wrapAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}
