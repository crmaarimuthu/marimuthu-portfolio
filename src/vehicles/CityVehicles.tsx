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
import { useGameStore } from "@/state/useGameStore";
import { safeCameraFraction } from "@/player/cameraCollision";
import { PARKED_VEHICLES, VEHICLE_ENTER_RADIUS, VEHICLE_MODELS, parkedCollisionHalf } from "./vehicleConfig";
import {
  applyContactResponse,
  createVehicleState,
  motorcycleLean,
  stepVehicle,
  type VehicleState,
} from "./vehiclePhysics";
import { VehicleModel, type VehicleRig } from "./VehicleModel";
import { VehicleSignals } from "./VehicleSignals";
import { FixedStepper, lerp, lerpAngle } from "@/engine/core/fixedStep";
import { vehicleRuntime } from "./vehicleRuntime";
import { worldEvents } from "@/engine/core/worldEvents";
import { environmentRuntime } from "@/world/environment/environmentRuntime";

/** Collision radius approximating a car body for the circle-vs-AABB resolver. */
const VEHICLE_COLLISION_RADIUS = 1.3;
const EXIT_SIDE_OFFSET = 2.2;
const EXIT_MAX_SPEED = 1.2;

/** Shared moving AABBs: pedestrians and drivers cannot pass through parked cars. */
export const PARKED_VEHICLE_WALLS: CollisionWall[] = PARKED_VEHICLES.map((p) => ({
  id: "parked-" + p.instanceId,
  active: true,
  bounds: { minX: p.x - 1.4, maxX: p.x + 1.4, minZ: p.z - 1.4, maxZ: p.z + 1.4 },
}));

/** Enter a vehicle programmatically (debug hook / mobile button). */
export const vehicleCommands = {
  requestEnter: null as string | null,
  /** Test hook (WorldDebugBridge): move the driven vehicle, at rest, to a pose. */
  place: null as { x: number; z: number; heading: number } | null,
};

/**
 * Enterable vehicles + the player's drive loop.
 *  - Dynamics (vehiclePhysics.ts) run on a fixed 120 Hz step; the render
 *    transform is interpolated between the last two steps.
 *  - Collisions: a swept test prevents tunnelling, then a contact normal
 *    from the circle-vs-AABB resolver feeds an impulse-style response
 *    (restitution + friction) instead of zeroing the speed.
 *  - Visuals: wheels spin with road speed, front wheels steer, the body
 *    pitches under braking / rolls in corners, motorcycles lean.
 */
export function CityVehicles({
  getInputState,
  getPlayerTransform,
  collisionWalls,
  onDrivingTransform,
  requestPlayerTeleport,
  heroDetail = false,
  lowDetail = false,
}: {
  getInputState: () => InputState;
  getPlayerTransform: () => PlayerTransform;
  collisionWalls: CollisionWall[];
  onDrivingTransform: (t: PlayerTransform) => void;
  requestPlayerTeleport: (t: PlayerTransform) => void;
  /** Full-detail mesh for the player's own car (HIGH/ULTRA). */
  heroDetail?: boolean;
  /** LOW preset: realistic cars draw their far mesh only. */
  lowDetail?: boolean;
}) {
  const statesRef = useRef<Map<string, VehicleState>>(
    new Map(PARKED_VEHICLES.map((p) => [p.instanceId, createVehicleState(p)])),
  );
  const prevRef = useRef<VehicleState | null>(null);
  const groupsRef = useRef<Map<string, THREE.Group>>(new Map());
  const rigsRef = useRef<Map<string, VehicleRig>>(new Map());
  const stepperRef = useRef(new FixedStepper(1 / 120, 12));
  const telemetryClock = useRef(0);
  const headlightsRef = useRef(false);
  const hornRef = useRef(false);

  useFrame((_, frameDt) => {
    const dt = Math.min(Math.max(frameDt, 0), 0.1);
    const store = useVehicleStore.getState();
    const input = getInputState();
    const drivingId = store.drivingVehicleId;
    const paused = useGameStore.getState().paused;
    // Horn (H): audio and startled pedestrians subscribe to the event.
    const horn = Boolean(drivingId) && !paused && input.hornHeld;
    if (horn !== hornRef.current) {
      hornRef.current = horn;
      worldEvents.emit("horn", { active: horn, x: vehicleRuntime.x, z: vehicleRuntime.z });
    }

    // Keep parked AABBs on their vehicles; the driven car must not collide with itself.
    for (let i = 0; i < PARKED_VEHICLES.length; i++) {
      const placement = PARKED_VEHICLES[i];
      const wall = PARKED_VEHICLE_WALLS[i];
      const state = statesRef.current.get(placement.instanceId);
      if (!state) continue;
      const half = parkedCollisionHalf(placement.model);
      wall.active = placement.instanceId !== drivingId;
      wall.bounds.minX = state.x - half;
      wall.bounds.maxX = state.x + half;
      wall.bounds.minZ = state.z - half;
      wall.bounds.maxZ = state.z + half;
    }

    let renderState: VehicleState | null = null;
    if (drivingId) {
      const placement = PARKED_VEHICLES.find((p) => p.instanceId === drivingId);
      const current = statesRef.current.get(drivingId);
      if (placement && current) {
        const spec = VEHICLE_MODELS[placement.model].spec;
        const collisionRadius = placement.model === "motorcycle" ? 0.68 : VEHICLE_COLLISION_RADIUS;
        const throttle = paused ? 0 : clamp(input.moveY + input.throttleAnalog - input.brakeAnalog, -1, 1);
        // moveX > 0 is D = screen/driver RIGHT; the physics' steer > 0 is a right turn.
        const control = { throttle, steer: paused ? 0 : input.moveX, handbrake: !paused && input.jumpHeld };
        if (input.headlightsTogglePressed) headlightsRef.current = !headlightsRef.current;

        const place = vehicleCommands.place;
        if (place) {
          vehicleCommands.place = null;
          const placed = createVehicleState(place);
          statesRef.current.set(drivingId, placed);
          prevRef.current = placed;
          stepperRef.current.reset();
        }
        if (!prevRef.current) prevRef.current = current;
        const alpha = stepperRef.current.advance(dt, (h) => {
          const before = statesRef.current.get(drivingId)!;
          prevRef.current = before;
          let next = stepVehicle(before, control, spec, h);
          // Swept test first: never tunnel through a thin wall at speed.
          const fraction = safeCameraFraction(before, next, collisionWalls, collisionRadius);
          if (fraction < 1) {
            next = { ...next, x: before.x + (next.x - before.x) * fraction, z: before.z + (next.z - before.z) * fraction };
          }
          const resolved = resolveWallCollisions({ x: next.x, z: next.z }, collisionRadius, collisionWalls);
          let nx = resolved.x - next.x, nz = resolved.z - next.z;
          if (fraction < 1 && Math.hypot(nx, nz) < 1e-6) {
            // Swept stop without penetration: use the reversed travel direction as the contact normal.
            const s = Math.sign(before.speed) || 1;
            nx = -Math.sin(before.heading) * s;
            nz = -Math.cos(before.heading) * s;
          }
          if (Math.hypot(nx, nz) > 1e-6) {
            const impactSpeed = Math.hypot(next.speed, next.lateral);
            next = applyContactResponse({ ...next, x: resolved.x, z: resolved.z }, nx, nz);
            if (impactSpeed > 2.5) worldEvents.emit("vehicle-impact", { x: next.x, z: next.z, speed: impactSpeed });
          }
          next = {
            ...next,
            x: clamp(next.x, CITY_BOUNDS.minX, CITY_BOUNDS.maxX),
            z: clamp(next.z, CITY_BOUNDS.minZ, CITY_BOUNDS.maxZ),
          };
          statesRef.current.set(drivingId, next);
        });
        const a = prevRef.current, b = statesRef.current.get(drivingId)!;
        renderState = { ...b, x: lerp(a.x, b.x, alpha), z: lerp(a.z, b.z, alpha), heading: lerpAngle(a.heading, b.heading, alpha) };
        onDrivingTransform({ x: renderState.x, z: renderState.z, heading: renderState.heading });

        Object.assign(vehicleRuntime, {
          drivingId, model: placement.model, speed: b.speed, rpm: b.rpm, gear: b.gear,
          redlineRpm: spec.redlineRpm, idleRpm: spec.idleRpm, tireSlip: b.tireSlip,
          throttle: control.throttle, braking: b.braking, handbrake: control.handbrake,
          steerAngle: b.steerAngle, x: b.x, z: b.z, heading: b.heading,
          headlights: headlightsRef.current || environmentRuntime.nightFactor > 0.35,
        });
        telemetryClock.current += dt;
        if (telemetryClock.current > 0.1) {
          telemetryClock.current = 0;
          useGameStore.getState().setTelemetry({ speedKmh: Math.abs(b.speed) * 3.6, gear: b.gear, rpm: b.rpm, redlineRpm: spec.redlineRpm, heading: b.heading, x: b.x, z: b.z });
        }

        if (input.interactPressed && Math.abs(b.speed) < EXIT_MAX_SPEED) {
          const exit = findExitSpot(b, collisionWalls);
          if (exit) {
            statesRef.current.set(drivingId, { ...b, speed: 0, lateral: 0, yawRate: 0 });
            requestPlayerTeleport(exit);
            store.exitVehicle();
            worldEvents.emit("vehicle-exit", { id: drivingId });
            prevRef.current = null;
            stepperRef.current.reset();
          }
        }
      }
    } else {
      vehicleRuntime.drivingId = null;
      vehicleRuntime.speed = 0;
      prevRef.current = null;
      // On foot: nearest enterable vehicle for the prompt/HUD.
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
      if (nearestId !== store.nearbyVehicleId) store.setNearbyVehicle(nearestId, nearestLabel);
      const requested = vehicleCommands.requestEnter;
      vehicleCommands.requestEnter = null;
      const canEnter = useOfficeStore.getState().chair.playerState === "NORMAL" && useNpcStore.getState().dialogue === null && !paused;
      if (canEnter && requested && statesRef.current.has(requested)) {
        store.enterVehicle(requested);
        worldEvents.emit("vehicle-enter", { id: requested });
      } else if (canEnter && input.interactPressed && nearestId) {
        store.enterVehicle(nearestId);
        worldEvents.emit("vehicle-enter", { id: nearestId });
      }
    }

    // Visual sync: pose, wheels, suspension feel.
    for (const [id, group] of groupsRef.current) {
      const state = id === drivingId && renderState ? renderState : statesRef.current.get(id);
      if (!state) continue;
      const placement = PARKED_VEHICLES.find((p) => p.instanceId === id);
      const isBike = placement?.model === "motorcycle";
      group.position.set(state.x, 0, state.z);
      group.rotation.order = "YXZ";
      group.rotation.y = state.heading;
      const k = 1 - Math.exp(-8 * dt);
      // Bike lean is around the tire contact line; positive roll about the
      // forward axis tilts the top toward the vehicle's right (−X local).
      const lean = isBike ? motorcycleLean(state) : 0;
      group.rotation.z += (lean - group.rotation.z) * k;
      const rig = rigsRef.current.get(id);
      if (rig) {
        const spin = state.wheelSpin;
        for (const w of rig.rearWheels) w.rotation.x = -spin;
        for (const w of rig.frontWheels) {
          w.rotation.order = "YXZ";
          w.rotation.x = -spin;
          // Group forward is +Z, the model is yawed π inside; a right steer
          // rotates the wheel's forward toward −X: negative yaw.
          w.rotation.y = -state.steerAngle;
        }
        if (!isBike) {
          // Brake dive / squat and body roll (visual suspension, not simulated springs).
          const pitch = clamp(-state.accel * 0.006, -0.05, 0.05);
          const roll = clamp(state.speed * state.yawRate * 0.0045, -0.045, 0.045);
          for (const body of rig.bodies) {
            body.rotation.x += (-pitch - body.rotation.x) * k;
            body.rotation.z += (roll - body.rotation.z) * k;
          }
        }
      }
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
          <VehicleModel model={placement.model} paint={placement.paint}
            hero={heroDetail && placement.instanceId === "my-car"}
            lowDetail={lowDetail}
            onRig={(rig) => {
              if (rig) rigsRef.current.set(placement.instanceId, rig);
              else rigsRef.current.delete(placement.instanceId);
            }} />
          <VehicleSignals instanceId={placement.instanceId} model={placement.model}
            getMotion={() => statesRef.current.get(placement.instanceId)} />
        </group>
      ))}
    </group>
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Try driver's side first (left-hand drive: the driver sits on the vehicle's left), then the other side, then behind. */
function findExitSpot(state: VehicleState, walls: CollisionWall[]): PlayerTransform | null {
  const left = { x: Math.cos(state.heading), z: -Math.sin(state.heading) };
  const candidates: Array<[number, number, number]> = [
    [left.x, left.z, EXIT_SIDE_OFFSET],
    [-left.x, -left.z, EXIT_SIDE_OFFSET],
    [-Math.sin(state.heading), -Math.cos(state.heading), EXIT_SIDE_OFFSET + 1],
  ];
  for (const [dx, dz, distance] of candidates) {
    const x = state.x + dx * distance;
    const z = state.z + dz * distance;
    if (x >= CITY_BOUNDS.minX + PLAYER_RADIUS && x <= CITY_BOUNDS.maxX - PLAYER_RADIUS && z >= CITY_BOUNDS.minZ + PLAYER_RADIUS && z <= CITY_BOUNDS.maxZ - PLAYER_RADIUS && !isPointBlocked({ x, z }, PLAYER_RADIUS, walls)) {
      return { x, z, heading: state.heading };
    }
  }
  return null;
}
