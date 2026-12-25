/** Small deterministic traffic-rule model shared by lights and ambient drivers. */
export type SignalAspect = "GREEN" | "AMBER" | "RED";
export type TrafficAxis = "horizontal" | "vertical";
const CYCLE = 28;
export function signalAspect(seconds: number, axis: TrafficAxis): SignalAspect {
  if (!Number.isFinite(seconds)) return "RED";
  const shifted = seconds + (axis === "vertical" ? 14 : 0);
  const phase = ((shifted % CYCLE) + CYCLE) % CYCLE;
  return phase < 11 ? "GREEN" : phase < 14 ? "AMBER" : "RED";
}
export interface TrafficMotion { distance: number; speed: number; }
/** Progress of a cruise driver, with bounded accel/braking and a stopping line. */
export function advanceTrafficMotion(
  current: TrafficMotion,
  dt: number,
  cruisingSpeed: number,
  distanceToStopLine: number,
  mustStop: boolean,
): TrafficMotion {
  if (!Number.isFinite(dt) || dt <= 0 || !Number.isFinite(current.distance) ||
      !Number.isFinite(current.speed) || !Number.isFinite(cruisingSpeed) ||
      !Number.isFinite(distanceToStopLine)) return current;
  const h = Math.min(dt, 0.05);
  const remaining = Math.max(0, distanceToStopLine - 0.45);
  const stoppingSpeed = mustStop ? Math.sqrt(2 * 8 * remaining) : cruisingSpeed;
  const target = Math.max(0, Math.min(cruisingSpeed, stoppingSpeed));
  const acceleration = target > current.speed ? 3.2 : 11;
  const change = Math.min(Math.abs(target - current.speed), acceleration * h);
  const speed = Math.max(0, current.speed + Math.sign(target - current.speed) * change);
  const travel = Math.max(0, Math.min(speed * h, mustStop ? remaining : Infinity));
  return { distance: current.distance + travel, speed: travel < speed * h - 1e-7 ? 0 : speed };
}
export function distanceToNextStop(progress: number, stops: readonly number[], perimeter: number): number {
  if (!Number.isFinite(progress) || !Number.isFinite(perimeter) || perimeter <= 0 || stops.length === 0) return Infinity;
  const location = ((progress % perimeter) + perimeter) % perimeter;
  return Math.min(...stops.map((s) => ((s - location) % perimeter + perimeter) % perimeter));
}
