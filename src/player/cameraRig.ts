/**
 * Pure camera-rig math (no three.js) so orbit placement, spring damping
 * and zoom are unit-testable.
 */
import { forwardVector } from "./cameraBasis";

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/**
 * Critically damped spring ("SmoothDamp", Game Programming Gems 4 §1.10).
 * Stable for any dt, never overshoots, frame-rate independent.
 */
export function smoothDamp(
  current: number,
  target: number,
  velocity: { v: number },
  smoothTime: number,
  dt: number,
): number {
  const st = Math.max(1e-4, smoothTime);
  const omega = 2 / st;
  const x = omega * dt;
  const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = current - target;
  const temp = (velocity.v + omega * change) * dt;
  velocity.v = (velocity.v - omega * temp) * exp;
  let output = target + (change + temp) * exp;
  // Prevent overshoot.
  if ((target - current > 0) === (output > target)) {
    output = target;
    velocity.v = (output - target) / Math.max(dt, 1e-6);
  }
  return output;
}

/**
 * Camera position for an orbit of radius `distance` around `pivot`, placed
 * *behind* yaw (opposite forwardVector(yaw)) and raised by `pitch`
 * (positive = looking down at the pivot).
 */
export function orbitPosition(pivot: Vec3, yaw: number, pitch: number, distance: number): Vec3 {
  const f = forwardVector(yaw);
  const horizontal = distance * Math.cos(pitch);
  return {
    x: pivot.x - f.x * horizontal,
    y: pivot.y + distance * Math.sin(pitch),
    z: pivot.z - f.z * horizontal,
  };
}

export const FOOT_ZOOM_MIN = 1.8;
export const FOOT_ZOOM_MAX = 9;

export function applyZoom(current: number, notches: number, min = FOOT_ZOOM_MIN, max = FOOT_ZOOM_MAX): number {
  if (!Number.isFinite(notches) || notches === 0) return current;
  // Multiplicative zoom feels uniform at every distance.
  return Math.min(max, Math.max(min, current * Math.pow(1.12, notches)));
}

/** Vehicle chase FOV widens with speed for a sense of velocity. */
export function speedFov(baseFov: number, speedMs: number): number {
  const t = Math.min(1, Math.max(0, Math.abs(speedMs) / 40));
  return baseFov + 14 * t * t;
}
