import type { InputState } from "@/engine/input/InputManager";

export interface PlayerTransform {
  x: number;
  z: number;
  /** Yaw in radians. */
  heading: number;
}

export const WALK_SPEED = 2.2; // m/s
export const RUN_SPEED = 5.5; // m/s
export const TURN_SMOOTHING = 10; // higher = snappier

/**
 * Movement is camera-relative (third-person "GTA-style" convention):
 * pushing "forward" moves the player away from the camera along the
 * camera's current facing, not toward a fixed world axis. `cameraYaw`
 * is the camera orbit's current yaw (see CameraController) — at
 * cameraYaw=0 the camera sits directly behind heading=0, so
 * `targetHeading = cameraYaw + atan2(-moveX, moveY)` reduces to the
 * original world-relative behaviour when cameraYaw is 0 (e.g. before
 * the camera has ever been orbited). The player turns to face
 * whichever direction is currently being pushed, relative to the
 * camera — pushing straight "up" always means "away from the camera,"
 * regardless of which way the character was previously facing.
 */
export function computeNextPlayerTransform(
  current: PlayerTransform,
  input: InputState,
  dt: number,
  cameraYaw = 0,
): PlayerTransform {
  if (!Number.isFinite(dt) || dt <= 0 || !Number.isFinite(cameraYaw) || !Number.isFinite(input.moveX) || !Number.isFinite(input.moveY)) return current;
  const hasMoveInput = input.moveX !== 0 || input.moveY !== 0;
  if (!hasMoveInput) {
    return current;
  }

  const targetHeading = cameraYaw + Math.atan2(-input.moveX, input.moveY);
  const heading = dampAngle(current.heading, targetHeading, TURN_SMOOTHING, dt);

  const speed = input.running ? RUN_SPEED : WALK_SPEED;
  const magnitude = Math.min(1, Math.hypot(input.moveX, input.moveY));

  const x = current.x + Math.sin(targetHeading) * speed * magnitude * dt;
  const z = current.z + Math.cos(targetHeading) * speed * magnitude * dt;

  return { x, z, heading };
}

function dampAngle(current: number, target: number, smoothing: number, dt: number): number {
  const delta = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  const t = 1 - Math.exp(-smoothing * dt);
  return current + delta * t;
}
