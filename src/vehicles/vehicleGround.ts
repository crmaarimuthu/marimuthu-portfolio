/**
 * Where a vehicle body sits on the terrain.
 *
 * Vehicles used to be drawn at y = 0 everywhere. The city plateau is flat,
 * but the drivable area reaches past it: between |x| = 150 m (plateau edge)
 * and the 158 m city bound the hills have already risen ~1 m, and past
 * z = 110 m the beach falls toward the sea. Parked or driven there, a
 * vehicle sank into the hillside (hidden by terrain in 904 samples of the
 * 20-cycle audit) or hovered over the sand.
 *
 * The body is set on the mean height under its four wheels, pitched and
 * rolled to the slope between them. This is a visual fit to the ground:
 * the driving model itself is still planar (no gravity along the slope).
 */
import { terrainHeight } from "@/world/terrain/terrain";

export interface GroundPose {
  /** Height of the body origin (ground under the wheels), metres. */
  y: number;
  /** Rotation about local X (group rotation.x): positive tips the nose down. */
  pitch: number;
  /** Rotation about local Z (group rotation.z): positive raises the left (+X) side. */
  roll: number;
}

export function vehicleGroundPose(
  x: number,
  z: number,
  heading: number,
  halfWheelbase: number,
  halfTrack: number,
  height: (x: number, z: number) => number = terrainHeight,
): GroundPose {
  const fx = Math.sin(heading), fz = Math.cos(heading); // forward
  const lx = Math.cos(heading), lz = -Math.sin(heading); // left (+X local)
  const at = (f: number, l: number) => height(x + fx * f + lx * l, z + fz * f + lz * l);
  const fl = at(halfWheelbase, halfTrack), fr = at(halfWheelbase, -halfTrack);
  const rl = at(-halfWheelbase, halfTrack), rr = at(-halfWheelbase, -halfTrack);
  const front = (fl + fr) / 2, rear = (rl + rr) / 2, left = (fl + rl) / 2, right = (fr + rr) / 2;
  return {
    y: (fl + fr + rl + rr) / 4,
    pitch: halfWheelbase > 0 ? -Math.atan2(front - rear, 2 * halfWheelbase) : 0,
    roll: halfTrack > 0 ? Math.atan2(left - right, 2 * halfTrack) : 0,
  };
}
