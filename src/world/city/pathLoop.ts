/**
 * Closed polyline loop helper used by traffic vehicles and pedestrians:
 * given a distance travelled along the loop's perimeter, returns the
 * world position and the heading of the direction of travel. Pure and
 * unit-tested (see pathLoop.test.ts) — no three.js dependency.
 */

export interface LoopPoint {
  x: number;
  z: number;
}

export interface LoopPose {
  x: number;
  z: number;
  /** Yaw in radians, same convention as PlayerTransform (forward = (sin h, cos h)). */
  heading: number;
}

export function loopPerimeter(points: LoopPoint[]): number {
  let total = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    total += Math.hypot(b.x - a.x, b.z - a.z);
  }
  return total;
}

export function advanceAlongLoop(points: LoopPoint[], distance: number): LoopPose {
  if (points.length === 0) {
    return { x: 0, z: 0, heading: 0 };
  }
  if (points.length === 1) {
    return { x: points[0].x, z: points[0].z, heading: 0 };
  }

  const perimeter = loopPerimeter(points);
  // All points may coincide. Without this guard modulo zero produces NaN,
  // which can propagate into Three.js transforms and break the render loop.
  if (!Number.isFinite(perimeter) || perimeter <= 1e-8 || !Number.isFinite(distance)) {
    return { x: points[0].x, z: points[0].z, heading: 0 };
  }
  let remaining = ((distance % perimeter) + perimeter) % perimeter;

  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const segment = Math.hypot(b.x - a.x, b.z - a.z);
    // Skip zero-length segments so coincident waypoints don't create
    // unstable headings at segment boundaries.
    if (segment <= 1e-8) continue;
    if (remaining <= segment || i === points.length - 1) {
      const t = segment === 0 ? 0 : remaining / segment;
      return {
        x: a.x + (b.x - a.x) * t,
        z: a.z + (b.z - a.z) * t,
        heading: Math.atan2(b.x - a.x, b.z - a.z),
      };
    }
    remaining -= segment;
  }

  return { x: points[0].x, z: points[0].z, heading: 0 };
}


/**
 * Replaces hard 90-degree corners with sampled quadratic turns.
 * The resulting polygon is still consumed by the existing, tested loop
 * movement code. Turn radius is capped to prevent path self-intersections
 * on narrow pedestrian pavement.
 */
export function roundLoopCorners(
  points: readonly LoopPoint[],
  radius: number,
  subdivisions = 8,
): LoopPoint[] {
  if (points.length < 3 || !Number.isFinite(radius) || radius <= 0) return [...points];
  const steps = Math.max(2, Math.min(24, Math.floor(subdivisions)));
  const rounded: LoopPoint[] = [];
  for (let i = 0; i < points.length; i++) {
    const prev = points[(i + points.length - 1) % points.length];
    const current = points[i];
    const next = points[(i + 1) % points.length];
    const inLength = Math.hypot(current.x - prev.x, current.z - prev.z);
    const outLength = Math.hypot(next.x - current.x, next.z - current.z);
    if (inLength <= 1e-6 || outLength <= 1e-6) {
      rounded.push(current);
      continue;
    }
    const cornerSize = Math.min(radius, inLength * 0.35, outLength * 0.35);
    const start = { x: current.x - (current.x - prev.x) / inLength * cornerSize,
      z: current.z - (current.z - prev.z) / inLength * cornerSize };
    const end = { x: current.x + (next.x - current.x) / outLength * cornerSize,
      z: current.z + (next.z - current.z) / outLength * cornerSize };
    for (let step = 0; step <= steps; step++) {
      const t = step / steps, a = (1-t)*(1-t), b = 2*(1-t)*t, c = t*t;
      rounded.push({ x: a*start.x + b*current.x + c*end.x,
        z: a*start.z + b*current.z + c*end.z });
    }
  }
  return rounded;
}
