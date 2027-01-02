"use client";
/* eslint-disable react-hooks/immutability -- TrafficSim is an imperative simulation object owned by this component and advanced in useFrame, outside React rendering (the R3F pattern used across src/world). */

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { VehicleModel, type VehicleRig } from "@/vehicles/VehicleModel";
import type { VehicleModelId } from "@/vehicles/vehicleConfig";
import { setOrientedWall, type CollisionWall } from "@/world/office/collision";
import { TrafficSim, type TrafficObstacle } from "./trafficAI";
import { cityAgents, playerAgent } from "./cityAgents";
import { worldEvents } from "@/engine/core/worldEvents";

/**
 * Ambient traffic driven by TrafficSim (trafficAI.ts): lane graph with
 * random routes, IDM car following, signals, intersection reservations,
 * and yielding to pedestrians and the player. Every car is a realistic
 * licensed model (vehicleConfig.ts), far LOD beyond 28 m.
 */
interface TrafficSpec { id: string; model: VehicleModelId; paint?: string; halfLength: number }

const TRAFFIC_SPECS: TrafficSpec[] = [
  { id: "traffic-0", model: "sedan", paint: "#1f3a5f", halfLength: 2.3 },
  { id: "traffic-1", model: "taxi", halfLength: 2.4 },
  { id: "traffic-2", model: "concept", paint: "#c9c9c4", halfLength: 2.2 },
  { id: "traffic-3", model: "suv", halfLength: 2.6 },
  { id: "traffic-4", model: "sedan", paint: "#3b3f45", halfLength: 2.3 },
  { id: "traffic-5", model: "van", halfLength: 3.0 },
  { id: "traffic-6", model: "truck", paint: "#7a1a17", halfLength: 2.9 },
  { id: "traffic-7", model: "concept", paint: "#6b1d1d", halfLength: 2.2 },
  { id: "traffic-8", model: "delivery", halfLength: 3.3 },
  { id: "traffic-9", model: "police", halfLength: 2.5 },
  { id: "traffic-10", model: "sedan", paint: "#e7e3da", halfLength: 2.3 },
  { id: "traffic-11", model: "suv", paint: "#4a5560", halfLength: 2.6 },
];

/** Per-car collision AABBs for the player; inactive for cars not spawned. */
export const TRAFFIC_COLLISION_WALLS: CollisionWall[] = TRAFFIC_SPECS.map((car) => ({
  id: car.id,
  active: false,
  height: car.halfLength > 3 ? 3.2 : 1.8,
  bounds: { minX: -999, maxX: -999, minZ: -999, maxZ: -999 },
}));

/** Read-only view for the HUD/debug bridge and tests. */
export const trafficRuntime = { sim: null as TrafficSim | null };

const SUBSTEP = 1 / 60;

export function TrafficVehicles({ count = TRAFFIC_SPECS.length, lowDetail = false }: { count?: number; lowDetail?: boolean }) {
  const active = useMemo(() => TRAFFIC_SPECS.slice(0, Math.min(count, TRAFFIC_SPECS.length)), [count]);
  const sim = useMemo(() => new TrafficSim(active.map((a) => ({ id: a.id, halfLength: a.halfLength }))), [active]);
  useEffect(() => {
    trafficRuntime.sim = sim;
    return () => {
      if (trafficRuntime.sim === sim) trafficRuntime.sim = null;
    };
  }, [sim]);
  const groupsRef = useRef<Map<string, THREE.Group>>(new Map());
  const rigsRef = useRef<Map<string, VehicleRig>>(new Map());
  const spinRef = useRef<Map<string, number>>(new Map());
  const accRef = useRef(0);

  useFrame((state, frameDt) => {
    const dt = Math.min(Math.max(frameDt, 0), 0.1);
    const player = playerAgent();
    const external: TrafficObstacle[] = [
      { ...player, radius: player.driving ? 2.2 : 0.45, kind: "player" },
      ...cityAgents.pedestrians.map((p) => ({ ...p, radius: 0.4, kind: "pedestrian" as const })),
    ];
    // Same clock as the signal lamps (StreetLife), so cars obey what is shown.
    sim.time = state.clock.elapsedTime - dt;
    accRef.current += dt;
    while (accRef.current >= SUBSTEP) {
      sim.step(SUBSTEP, external);
      for (const h of sim.honks) worldEvents.emit("traffic-horn", { x: h.x, z: h.z });
      accRef.current -= SUBSTEP;
    }
    cityAgents.stats.honks = sim.honkCount;

    const agents = cityAgents.cars;
    agents.length = 0;
    for (const wall of TRAFFIC_COLLISION_WALLS) wall.active = false;
    sim.cars.forEach((car, i) => {
      const pose = sim.pose(car);
      agents.push({ x: pose.x, z: pose.z, vx: Math.sin(pose.heading) * car.v, vz: Math.cos(pose.heading) * car.v });
      const group = groupsRef.current.get(car.id);
      if (group) {
        group.position.set(pose.x, 0, pose.z);
        const delta = Math.atan2(Math.sin(pose.heading - group.rotation.y), Math.cos(pose.heading - group.rotation.y));
        group.rotation.y += delta * (1 - Math.exp(-14 * dt));
      }
      const rig = rigsRef.current.get(car.id);
      if (rig) {
        const spin = (spinRef.current.get(car.id) ?? 0) + (car.v * dt) / 0.34;
        spinRef.current.set(car.id, spin);
        for (const w of [...rig.frontWheels, ...rig.rearWheels]) w.rotation.x = -spin;
      }
      const wall = TRAFFIC_COLLISION_WALLS[i];
      wall.active = true;
      // The body's own footprint, turned with the car (was a 0.6 × half-length square).
      const halfLength = active[i].halfLength;
      setOrientedWall(wall, pose.x, pose.z, halfLength > 3 ? 1.2 : 0.95, halfLength, pose.heading);
    });
  });

  return (
    <group>
      {active.map((car) => {
        const c = sim.cars.find((x) => x.id === car.id)!;
        const pose = sim.pose(c);
        return (
          <group
            key={car.id}
            position={[pose.x, 0, pose.z]}
            rotation={[0, pose.heading, 0]}
            ref={(node) => {
              if (node) groupsRef.current.set(car.id, node);
              else groupsRef.current.delete(car.id);
            }}
          >
            <VehicleModel model={car.model} paint={car.paint} lowDetail={lowDetail}
              onRig={(rig) => {
                if (rig) rigsRef.current.set(car.id, rig);
                else rigsRef.current.delete(car.id);
              }} />
          </group>
        );
      })}
    </group>
  );
}
