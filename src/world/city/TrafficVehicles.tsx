"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { VehicleModel } from "@/vehicles/VehicleModel";
import type { VehicleModelId } from "@/vehicles/vehicleConfig";
import type { CollisionWall } from "@/world/office/collision";
import { advanceAlongLoop, loopPerimeter, roundLoopCorners, type LoopPoint } from "./pathLoop";
import { advanceTrafficMotion, distanceToNextStop, signalAspect, type TrafficMotion } from "./trafficFlow";

// Two opposing one-way lanes, with radiused 90-degree corners to avoid
// the instant snap-and-rotate seen in the previous ambient traffic.
const OUTER_CORNERS: LoopPoint[] = [
  { x: -50, z: 2 }, { x: 50, z: 2 },
  { x: 50, z: 54 }, { x: -50, z: 54 },
];
const INNER_CORNERS: LoopPoint[] = [
  { x: -54, z: 6 }, { x: -54, z: 50 },
  { x: 54, z: 50 }, { x: 54, z: 6 },
];
const OUTER_LOOP = roundLoopCorners(OUTER_CORNERS, 3, 8);
const INNER_LOOP = roundLoopCorners(INNER_CORNERS, 3, 8);

/** Distances to physical stop lines, 5.2m before each lane intersection. */
function stopLinesFor(loop: LoopPoint[], corners: LoopPoint[]): number[] {
  const length = loopPerimeter(loop);
  return corners.map((corner) => {
    let traversed = 0, nearest = Infinity, closest = 0;
    for (let i = 0; i < loop.length; i++) {
      const a = loop[i], b = loop[(i + 1) % loop.length];
      const dx = b.x - a.x, dz = b.z - a.z;
      const segment = Math.hypot(dx, dz);
      if (segment < 1e-8) continue;
      const t = Math.max(0, Math.min(1, ((corner.x-a.x)*dx+(corner.z-a.z)*dz)/(segment*segment)));
      const px = a.x + dx*t, pz = a.z + dz*t;
      const squared = (corner.x-px)**2+(corner.z-pz)**2;
      if (squared < nearest) { nearest = squared; closest = traversed + segment*t; }
      traversed += segment;
    }
    return ((closest - 5.2) % length + length) % length;
  });
}

interface TrafficCar {
  id: string;
  model: VehicleModelId;
  loop: LoopPoint[];
  stops: number[];
  perimeter: number;
  cruiseSpeed: number;
  startOffset: number;
}
const OUTER_STOPS = stopLinesFor(OUTER_LOOP, OUTER_CORNERS);
const INNER_STOPS = stopLinesFor(INNER_LOOP, INNER_CORNERS);
const TRAFFIC_CARS: TrafficCar[] = [
  { id: "traffic-sedan", model: "sedan", loop: OUTER_LOOP, stops: OUTER_STOPS, perimeter: loopPerimeter(OUTER_LOOP), cruiseSpeed: 8, startOffset: 8 },
  { id: "traffic-taxi", model: "taxi", loop: OUTER_LOOP, stops: OUTER_STOPS, perimeter: loopPerimeter(OUTER_LOOP), cruiseSpeed: 7.5, startOffset: 130 },
  { id: "traffic-suv", model: "suv", loop: INNER_LOOP, stops: INNER_STOPS, perimeter: loopPerimeter(INNER_LOOP), cruiseSpeed: 7, startOffset: 48 },
  { id: "traffic-van", model: "van", loop: INNER_LOOP, stops: INNER_STOPS, perimeter: loopPerimeter(INNER_LOOP), cruiseSpeed: 6.5, startOffset: 190 },
];

/** Shared per-car collision AABBs; disabled for traffic hidden on LOW. */
export const TRAFFIC_COLLISION_WALLS: CollisionWall[] = TRAFFIC_CARS.map((car) => ({
  id: car.id,
  active: false,
  bounds: { minX: -999, maxX: -999, minZ: -999, maxZ: -999 },
}));

export function TrafficVehicles({ count = TRAFFIC_CARS.length }: { count?: number }) {
  const active = TRAFFIC_CARS.slice(0, count);
  const elapsedRef = useRef(0);
  const carsRef = useRef<Map<string, TrafficMotion>>(new Map(
    TRAFFIC_CARS.map((car) => [car.id, { distance: car.startOffset, speed: car.cruiseSpeed * 0.6 }]),
  ));
  const groupsRef = useRef<Map<string, THREE.Group>>(new Map());

  useFrame((_, frameDt) => {
    const dt = Math.min(Math.max(frameDt, 0), 0.05);
    elapsedRef.current += dt;
    for (const wall of TRAFFIC_COLLISION_WALLS) wall.active = false;
    for (const car of active) {
      const motion = carsRef.current.get(car.id);
      const group = groupsRef.current.get(car.id);
      if (!motion || !group) continue;
      const currentPose = advanceAlongLoop(car.loop, motion.distance);
      const axis = Math.abs(Math.sin(currentPose.heading)) > Math.abs(Math.cos(currentPose.heading))
        ? "horizontal" : "vertical";
      const mustStop = signalAspect(elapsedRef.current, axis) !== "GREEN";
      const nextMotion = advanceTrafficMotion(
        motion, dt, car.cruiseSpeed,
        distanceToNextStop(motion.distance, car.stops, car.perimeter),
        mustStop,
      );
      carsRef.current.set(car.id, nextMotion);
      const pose = advanceAlongLoop(car.loop, nextMotion.distance);
      group.position.set(pose.x, 0, pose.z);
      const delta = Math.atan2(Math.sin(pose.heading - group.rotation.y), Math.cos(pose.heading - group.rotation.y));
      group.rotation.y += delta * (1 - Math.exp(-9 * dt));
      const collider = TRAFFIC_COLLISION_WALLS.find((wall) => wall.id === car.id)!;
      collider.active = true;
      const radius = 1.35;
      collider.bounds.minX = pose.x - radius;
      collider.bounds.maxX = pose.x + radius;
      collider.bounds.minZ = pose.z - radius;
      collider.bounds.maxZ = pose.z + radius;
    }
  });

  return (
    <group>
      {active.map((car) => {
        const pose = advanceAlongLoop(car.loop, car.startOffset);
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
            <VehicleModel model={car.model} />
          </group>
        );
      })}
    </group>
  );
}
