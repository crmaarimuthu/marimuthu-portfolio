import { playerRuntime } from "@/player/PlayerCapsule";
import { vehicleRuntime } from "@/vehicles/vehicleRuntime";

/**
 * Shared per-frame positions so traffic and pedestrians can see each other
 * and the player. Written by TrafficVehicles / CityPedestrians, read the
 * next frame (one frame of latency is invisible at these speeds).
 */
export interface AgentPoint { x: number; z: number; vx: number; vz: number }

export const cityAgents = {
  cars: [] as AgentPoint[],
  pedestrians: [] as AgentPoint[],
  /** AI reaction counters for the debug bridge and browser checks. */
  stats: { honks: 0, startles: 0, alarmed: 0 },
};

/** The player as one moving point: the driven vehicle, or the person on foot. */
export function playerAgent(): AgentPoint & { driving: boolean } {
  if (vehicleRuntime.drivingId) {
    const h = vehicleRuntime.heading;
    return { x: vehicleRuntime.x, z: vehicleRuntime.z, vx: Math.sin(h) * vehicleRuntime.speed, vz: Math.cos(h) * vehicleRuntime.speed, driving: true };
  }
  const l = playerRuntime.locomotion;
  return { x: l.x, z: l.z, vx: l.vx, vz: l.vz, driving: false };
}
