"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { InputState } from "@/engine/input/InputManager";
import type { PlayerTransform } from "@/player/playerMovement";
import { PLAYER_RADIUS } from "@/player/PlayerConfig";
import { isPointBlocked, resolveWallCollisions, type CollisionWall } from "@/world/office/collision";
import { CITY_BOUNDS } from "@/world/city/cityLayout";
import { useVehicleStore } from "@/state/useVehicleStore";
import { useOfficeStore } from "@/state/useOfficeStore";
import { useNpcStore } from "@/state/useNpcStore";
import { safeCameraFraction } from "@/player/cameraCollision";
import { PARKED_VEHICLES, VEHICLE_ENTER_RADIUS, VEHICLE_MODELS } from "./vehicleConfig";
import { stepVehicle, type VehicleState } from "./vehiclePhysics";
import { VehicleModel } from "./VehicleModel";
import { VehicleSignals } from "./VehicleSignals";

/** Collision radius approximating a car body for the circle-vs-AABB resolver. */
const VEHICLE_COLLISION_RADIUS = 1.3;
/** Where the player is placed relative to the vehicle when exiting (driver's side). */
const EXIT_SIDE_OFFSET = 2.2;

/** Shared moving AABBs: pedestrians and drivers cannot pass through parked cars. */
export const PARKED_VEHICLE_WALLS: CollisionWall[] = PARKED_VEHICLES.map((p) => ({
  id: "parked-" + p.instanceId,
  active: true,
  bounds: { minX: p.x - 1.4, maxX: p.x + 1.4,
    minZ: p.z - 1.4, maxZ: p.z + 1.4 },
}));

/**
 * Renders every enterable vehicle and runs the drive loop. Per-frame
 * vehicle transforms live in a ref map (no React re-renders — same
 * pattern as the player transform); the Zustand store only carries the
 * enter/exit/nearby mode flags. Walking up to a vehicle and pressing
 * E (or the mobile DRIVE button) takes the wheel: joystick/WASD then
 * feed the arcade physics in vehiclePhysics.ts, the camera follows the
 * vehicle through the existing player-transform getter, and E again
 * steps out onto the nearest unblocked spot.
 */
export function CityVehicles({
  getInputState,
  getPlayerTransform,
  collisionWalls,
  onDrivingTransform,
  requestPlayerTeleport,
}: {
  getInputState: () => InputState;
  getPlayerTransform: () => PlayerTransform;
  collisionWalls: CollisionWall[];
  /** Called every driving frame so the camera/zone systems follow the vehicle. */
  onDrivingTransform: (t: PlayerTransform) => void;
  /** Repositions the on-foot player (used when stepping out of a vehicle). */
  requestPlayerTeleport: (t: PlayerTransform) => void;
}) {
  const statesRef = useRef<Map<string, VehicleState>>(
    new Map(
      PARKED_VEHICLES.map((p) => [p.instanceId, { x: p.x, z: p.z, heading: p.heading, speed: 0 }]),
    ),
  );
  const groupsRef = useRef<Map<string, THREE.Group>>(new Map());

  useFrame((_, frameDt) => {
    const dt = Math.min(Math.max(frameDt, 0), 0.05);
    const store = useVehicleStore.getState();
    const input = getInputState();
    const drivingId = store.drivingVehicleId;

    // Update before physics and disable the driven car AABB (self-collision).
    for (let i = 0; i < PARKED_VEHICLES.length; i++) {
      const placement = PARKED_VEHICLES[i];
      const wall = PARKED_VEHICLE_WALLS[i];
      const state = statesRef.current.get(placement.instanceId);
      if (!state) continue;
      const half = placement.model === "motorcycle" ? 0.65 : 1.45;
      wall.active = placement.instanceId !== drivingId;
      wall.bounds.minX = state.x - half;
      wall.bounds.maxX = state.x + half;
      wall.bounds.minZ = state.z - half;
      wall.bounds.maxZ = state.z + half;
    }

    if (drivingId) {
      const placement = PARKED_VEHICLES.find((p) => p.instanceId === drivingId);
      const state = statesRef.current.get(drivingId);
      if (placement && state) {
        const spec = VEHICLE_MODELS[placement.model].spec;
        let next = stepVehicle(state, { throttle: input.moveY, steer: input.moveX }, spec, dt);

        // Circle-vs-AABB against the same walls the player uses; a
        // resolved pushback also kills the speed so the car doesn't
        // grind through facades.
        const collisionRadius = placement.model === "motorcycle" ? 0.68 : VEHICLE_COLLISION_RADIUS;
        const safeFraction = safeCameraFraction(state, next, collisionWalls, collisionRadius);
        if (safeFraction < 1) {
          next = { ...next, x: state.x + (next.x - state.x) * safeFraction,
            z: state.z + (next.z - state.z) * safeFraction, speed: 0 };
        }
        const resolved = resolveWallCollisions({ x: next.x, z: next.z }, collisionRadius, collisionWalls);
        const bumped = safeFraction < 1 || resolved.x !== next.x || resolved.z !== next.z;
        next = {
          x: clamp(resolved.x, CITY_BOUNDS.minX, CITY_BOUNDS.maxX),
          z: clamp(resolved.z, CITY_BOUNDS.minZ, CITY_BOUNDS.maxZ),
          heading: next.heading,
          speed: bumped ? 0 : next.speed,
        };

        statesRef.current.set(drivingId, next);
        onDrivingTransform({ x: next.x, z: next.z, heading: next.heading });

        if (input.interactPressed && Math.abs(next.speed) < 0.65) {
          const exit = findExitSpot(next, collisionWalls);
          if (exit) {
            statesRef.current.set(drivingId, { ...next, speed: 0 });
            requestPlayerTeleport(exit);
            store.exitVehicle();
          }
        }
      }
    } else {
      // On foot: track the nearest enterable vehicle for the prompt/HUD.
      const player = getPlayerTransform();
      let nearestId: string | null = null;
      let nearestLabel: string | null = null;
      let nearestDistance = VEHICLE_ENTER_RADIUS;
      for (const placement of PARKED_VEHICLES) {
        const state = statesRef.current.get(placement.instanceId);
        if (!state) continue;
        const d = Math.hypot(state.x - player.x, state.z - player.z);
        if (d < nearestDistance) {
          nearestDistance = d;
          nearestId = placement.instanceId;
          nearestLabel = placement.promptLabel;
        }
      }
      if (nearestId !== store.nearbyVehicleId) {
        store.setNearbyVehicle(nearestId, nearestLabel);
      }
      if (input.interactPressed && nearestId &&
          useOfficeStore.getState().chair.playerState === "NORMAL" &&
          useNpcStore.getState().dialogue === null) {
        store.enterVehicle(nearestId);
      }
    }

    // Sync visuals from the state map.
    for (const [id, group] of groupsRef.current) {
      const state = statesRef.current.get(id);
      if (!state) continue;
      group.position.set(state.x, 0, state.z);
      group.rotation.y = state.heading;
      const placement = PARKED_VEHICLES.find((p) => p.instanceId === id);
      const steer = drivingId === id ? input.moveX : 0;
      const lean = -steer * Math.min(Math.abs(state.speed) / 10, 1) *
        (placement?.model === "motorcycle" ? 0.22 : 0.055);
      group.rotation.z += (lean - group.rotation.z) * (1 - Math.exp(-8 * dt));
    }
  });

  return (
    <group>
      {PARKED_VEHICLES.map((placement) => (
        <group
          key={placement.instanceId}
          ref={(node) => {
            if (node) groupsRef.current.set(placement.instanceId, node);
            else groupsRef.current.delete(placement.instanceId);
          }}
          position={[placement.x, 0, placement.z]}
          rotation={[0, placement.heading, 0]}
        >
          <VehicleModel model={placement.model} />
          <VehicleSignals instanceId={placement.instanceId} model={placement.model}
            getInputState={getInputState}
            getMotion={() => statesRef.current.get(placement.instanceId)} />
        </group>
      ))}
    </group>
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Try driver's side first, then the other side, then behind the vehicle. */
function findExitSpot(state: VehicleState, walls: CollisionWall[]): PlayerTransform | null {
  const candidates: Array<[number, number]> = [
    [state.heading + Math.PI / 2, EXIT_SIDE_OFFSET],
    [state.heading - Math.PI / 2, EXIT_SIDE_OFFSET],
    [state.heading + Math.PI, EXIT_SIDE_OFFSET + 1],
  ];
  for (const [angle, distance] of candidates) {
    const x = state.x + Math.sin(angle) * distance;
    const z = state.z + Math.cos(angle) * distance;
    if (x >= CITY_BOUNDS.minX + PLAYER_RADIUS && x <= CITY_BOUNDS.maxX - PLAYER_RADIUS && z >= CITY_BOUNDS.minZ + PLAYER_RADIUS && z <= CITY_BOUNDS.maxZ - PLAYER_RADIUS && !isPointBlocked({ x, z }, PLAYER_RADIUS, walls)) {
      return { x, z, heading: state.heading };
    }
  }
  return null;
}
