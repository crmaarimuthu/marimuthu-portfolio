"use client";

import { useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { InputState } from "@/engine/input/InputManager";
import type { PlayerTransform } from "@/player/playerMovement";
import { PLAYER_RADIUS } from "@/player/PlayerConfig";
import { isPointBlocked, resolveWallCollisions, setOrientedWall, type CollisionWall } from "@/world/office/collision";
import { CITY_BOUNDS } from "@/world/city/cityLayout";
import { useVehicleStore } from "@/state/useVehicleStore";
import { useOfficeStore } from "@/state/useOfficeStore";
import { useNpcStore } from "@/state/useNpcStore";
import { useGameStore } from "@/state/useGameStore";
import { safeCameraFraction } from "@/player/cameraCollision";
import { PARKED_VEHICLES, VEHICLE_MODELS, parkedVehicleHeight, vehicleHalfWidth, type VehicleModelId } from "./vehicleConfig";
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
import { beginEntry, beginExit, lifecyclePose, stepLifecycle } from "./vehicleLifecycle";
import { lifecycleRuntime } from "./lifecycleRuntime";
import { VEHICLE_ANCHORS, steeringWheelRotation } from "./seatTargets";
import { isSeatClear } from "./exitSpot";
import { pickEnterableVehicle, type VehicleFootprint } from "./vehicleReach";
import { approachPath, approachPathLength } from "./approachPath";
import { vehicleGroundPose } from "./vehicleGround";

/** Collision radius approximating a car body for the circle-vs-AABB resolver. */
const VEHICLE_COLLISION_RADIUS = 1.3;
const EXIT_SIDE_OFFSET = 2.2;
const EXIT_MAX_SPEED = 1.2;

/** Shared moving AABBs: pedestrians and drivers cannot pass through parked cars. */
export const PARKED_VEHICLE_WALLS: CollisionWall[] = PARKED_VEHICLES.map((p) => ({
  id: "parked-" + p.instanceId,
  active: true,
  height: parkedVehicleHeight(p.model),
  bounds: { minX: 0, maxX: 0, minZ: 0, maxZ: 0 },
})).map((wall, i) => {
  const p = PARKED_VEHICLES[i];
  setOrientedWall(wall, p.x, p.z, vehicleHalfWidth(p.model), VEHICLE_MODELS[p.model].length * 0.5, p.heading);
  return wall;
});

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
  /** Seconds left to show "no room to get out". */
  const exitBlockedClock = useRef(0);
  const hornRef = useRef(false);
  const scene = useThree((s) => s.scene);
  const playerRef = useRef<THREE.Object3D | null>(null);
  const exitRef = useRef<PlayerTransform | null>(null);
  const exitLocalRef = useRef(new THREE.Vector3());
  const seatRootRef = useRef(new THREE.Vector3());
  const tmpQ = useRef(new THREE.Quaternion());
  const tmpV = useRef(new THREE.Vector3());

  /** E near a vehicle: walk to its door (mount point), then get in. */
  function startEntry(id: string, player: PlayerTransform) {
    const placement = PARKED_VEHICLES.find((p) => p.instanceId === id);
    const state = statesRef.current.get(id);
    const group = groupsRef.current.get(id);
    if (!placement || !state || !group) return;
    const lc = lifecycleRuntime;
    const anchors = VEHICLE_ANCHORS[placement.model];
    const [mx, , mz] = anchors.mount;
    const c = Math.cos(state.heading), sn = Math.sin(state.heading);
    let to = { x: state.x + mx * c + mz * sn, z: state.z - mx * sn + mz * c, heading: state.heading };
    // A blocked door side (wall, another car): get in from where the player stands.
    const others = collisionWalls.filter((w) => w.id !== "parked-" + id);
    if (!isSeatClear(to, others)) to = { x: player.x, z: player.z, heading: state.heading };
    lc.approachFrom = { ...player };
    lc.approachTo = to;
    lc.approachPath = approachPath(player, to, {
      id, x: state.x, z: state.z, heading: state.heading,
      halfWidth: vehicleHalfWidth(placement.model), halfLength: VEHICLE_MODELS[placement.model].length * 0.5,
    });
    lc.vehicle = group;
    lc.anchors = anchors;
    lc.state = beginEntry(lc.state, id, anchors.kind, approachPathLength(lc.approachPath));
    lc.pose = lifecyclePose(lc.state);
    if (lc.state.phase === "ENTERING") beginDrive(id);
  }

  /** The player sits down: the vehicle becomes the driven one (camera, HUD, physics). */
  function beginDrive(id: string) {
    useVehicleStore.getState().enterVehicle(id);
    worldEvents.emit("vehicle-enter", { id });
    prevRef.current = null;
    stepperRef.current.reset();
  }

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

    // --- Lifecycle: ON_FOOT → APPROACHING → ENTERING → DRIVING → EXITING.
    const lc = lifecycleRuntime;
    const activeId = lc.state.vehicleId;
    const stepped = stepLifecycle(lc.state, paused ? 0 : dt);
    lc.state = stepped.state;
    for (const phase of stepped.entered) {
      if (phase === "ENTERING" && activeId) beginDrive(activeId);
      else if (phase === "DRIVING") lc.counts.entries++;
      else if (phase === "ON_FOOT" && activeId) {
        // The walk out ends at the exit spot: hand the player back to locomotion there.
        const exit = exitRef.current;
        if (exit) requestPlayerTeleport(exit);
        exitRef.current = null;
        store.exitVehicle();
        worldEvents.emit("vehicle-exit", { id: activeId });
        lc.counts.exits++;
        lc.vehicle = null;
        lc.anchors = null;
        prevRef.current = null;
        stepperRef.current.reset();
      }
    }
    lc.pose = lifecyclePose(lc.state);

    // Keep parked AABBs on their vehicles; the driven car must not collide with itself.
    for (let i = 0; i < PARKED_VEHICLES.length; i++) {
      const placement = PARKED_VEHICLES[i];
      const wall = PARKED_VEHICLE_WALLS[i];
      const state = statesRef.current.get(placement.instanceId);
      if (!state) continue;
      wall.active = placement.instanceId !== drivingId;
      setOrientedWall(wall, state.x, state.z, vehicleHalfWidth(placement.model), VEHICLE_MODELS[placement.model].length * 0.5, state.heading);
    }

    let renderState: VehicleState | null = null;
    if (drivingId) {
      const placement = PARKED_VEHICLES.find((p) => p.instanceId === drivingId);
      const current = statesRef.current.get(drivingId);
      if (placement && current) {
        const spec = VEHICLE_MODELS[placement.model].spec;
        const collisionRadius = placement.model === "motorcycle" ? 0.68 : VEHICLE_COLLISION_RADIUS;
        // Controls are live only once seated (not while getting in or out).
        const live = !paused && lc.pose.controls;
        const current0 = current.speed;
        // E while moving: brake to a stop first (throttle input cancels it).
        if (live && input.interactPressed && Math.abs(current0) >= EXIT_MAX_SPEED) lc.exitPending = !lc.exitPending;
        if (lc.exitPending && (!live || Math.abs(input.moveY + input.throttleAnalog) > 0.1)) lc.exitPending = false;
        const braking = lc.exitPending ? (Math.abs(current0) > 0.5 ? -Math.sign(current0) : 0) : null;
        const throttle = braking !== null ? braking : live ? clamp(input.moveY + input.throttleAnalog - input.brakeAnalog, -1, 1) : 0;
        // moveX > 0 is D = screen/driver RIGHT; the physics' steer > 0 is a right turn.
        const control = { throttle, steer: live ? input.moveX : 0, handbrake: lc.exitPending || (live ? input.jumpHeld : true) };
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

        exitBlockedClock.current = Math.max(0, exitBlockedClock.current - dt);
        const notice = lc.exitPending ? "braking" : exitBlockedClock.current > 0 ? "blocked" : null;
        if (useVehicleStore.getState().exitNotice !== notice) useVehicleStore.getState().setExitNotice(notice);
        lc.steer = b.steerAngle;
        lc.lean = placement.model === "motorcycle" ? motorcycleLean(b) : 0;
        lc.braking = b.braking ? 1 : 0;
        const wantsExit = live && Math.abs(b.speed) < EXIT_MAX_SPEED && (input.interactPressed || lc.exitPending);
        if (wantsExit) {
          const exit = findExitSpot(b, placement.model, collisionWalls, VEHICLE_ANCHORS[placement.model].mount);
          lc.exitPending = false;
          lc.exitBlocked = !exit;
          if (!exit) exitBlockedClock.current = 2.5;
          if (exit) {
            statesRef.current.set(drivingId, { ...b, speed: 0, lateral: 0, yawRate: 0 });
            exitRef.current = exit;
            // Exit spot in vehicle space, for the walk out.
            const c = Math.cos(b.heading), sn = Math.sin(b.heading);
            const dx = exit.x - b.x, dz = exit.z - b.z;
            exitLocalRef.current.set(dx * c - dz * sn, 0, dx * sn + dz * c);
            lc.state = beginExit(lc.state);
            lc.pose = lifecyclePose(lc.state);
          }
        }
      }
    } else {
      vehicleRuntime.drivingId = null;
      vehicleRuntime.speed = 0;
      prevRef.current = null;
      // On foot: nearest enterable vehicle for the prompt/HUD.
      const player = getPlayerTransform();
      // Reach is to the body footprint, so a long truck is enterable from
      // its tailgate and the car at the player's side beats a bike nearby.
      const footprints: VehicleFootprint[] = [];
      for (const placement of PARKED_VEHICLES) {
        const state = statesRef.current.get(placement.instanceId);
        if (!state) continue;
        footprints.push({
          id: placement.instanceId, x: state.x, z: state.z, heading: state.heading,
          halfWidth: vehicleHalfWidth(placement.model), halfLength: VEHICLE_MODELS[placement.model].length * 0.5,
        });
      }
      const pick = pickEnterableVehicle(player.x, player.z, footprints);
      const nearestId = pick?.id ?? null;
      const nearestLabel = nearestId ? PARKED_VEHICLES.find((p) => p.instanceId === nearestId)?.promptLabel ?? null : null;
      if (nearestId !== store.nearbyVehicleId) store.setNearbyVehicle(nearestId, nearestLabel);
      const requested = vehicleCommands.requestEnter;
      vehicleCommands.requestEnter = null;
      const canEnter = lc.state.phase === "ON_FOOT" && useOfficeStore.getState().chair.playerState === "NORMAL" && useNpcStore.getState().dialogue === null && !paused;
      const target = canEnter ? (requested && statesRef.current.has(requested) ? requested : input.interactPressed ? nearestId : null) : null;
      if (target) startEntry(target, player);
    }

    // Visual sync: pose, wheels, suspension feel.
    for (const [id, group] of groupsRef.current) {
      const state = id === drivingId && renderState ? renderState : statesRef.current.get(id);
      if (!state) continue;
      const placement = PARKED_VEHICLES.find((p) => p.instanceId === id);
      const isBike = placement?.model === "motorcycle";
      // Sit on the terrain (the drivable area reaches past the flat plateau).
      const model = placement?.model ?? "concept";
      const ground = vehicleGroundPose(state.x, state.z, state.heading, VEHICLE_MODELS[model].length * 0.36, Math.max(0.2, vehicleHalfWidth(model) - 0.05));
      group.position.set(state.x, ground.y, state.z);
      group.rotation.order = "YXZ";
      group.rotation.y = state.heading;
      const k = 1 - Math.exp(-8 * dt);
      group.rotation.x += (ground.pitch - group.rotation.x) * k;
      // Bike lean is around the tire contact line; positive roll about the
      // forward axis tilts the top toward the vehicle's right (−X local).
      const lean = isBike ? motorcycleLean(state) : ground.roll;
      group.rotation.z += (lean - group.rotation.z) * k;
      if (id === drivingId) vehicleRuntime.y = ground.y;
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
        const wheelRot = steeringWheelRotation(state.steerAngle);
        for (const sw of rig.steering) {
          const ax = sw.userData.axis as { x: number; y: number; z: number } | undefined;
          if (ax) sw.quaternion.setFromAxisAngle(tmpV.current.set(ax.x, ax.y, ax.z), -wheelRot);
        }
        const doorOpen = id === lc.state.vehicleId ? lc.pose.door : 0;
        for (const door of rig.doors) door.rotation.y = ((door.userData.openSign as number) || 1) * doorOpen * 1.1;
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

    // --- Attach the player (after the vehicle moved this frame: no lag at speed).
    if (lc.pose.attached && lc.vehicle && lc.anchors) {
      const player = (playerRef.current ??= scene.getObjectByName("player") ?? null);
      if (player) {
        const a = lc.anchors;
        seatRootRef.current.set(a.hip[0], 0, a.hip[2]);
        const from = lc.state.phase === "EXITING" ? exitLocalRef.current : tmpV.current.set(...a.mount);
        lc.localRoot.copy(from).lerp(seatRootRef.current, lc.pose.along);
        lc.vehicle.getWorldQuaternion(tmpQ.current);
        player.quaternion.copy(tmpQ.current);
        player.position.copy(lc.localRoot).applyQuaternion(tmpQ.current).add(lc.vehicle.getWorldPosition(tmpV.current));
      }
    }
  });


  return (
    <group>
      {PARKED_VEHICLES.map((placement) => (
        <group
          key={placement.instanceId}
          name={`vehicle:${placement.instanceId}`}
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

/**
 * Where the player stands after getting out: beside the driver's door
 * (the vehicle's measured mount point; left-hand drive), else the same
 * spot on the other side, else behind.
 */
function findExitSpot(state: VehicleState, model: VehicleModelId, walls: CollisionWall[], mount: [number, number, number]): PlayerTransform | null {
  const c = Math.cos(state.heading), sn = Math.sin(state.heading);
  const at = (lx: number, lz: number) => ({ x: state.x + lx * c + lz * sn, z: state.z - lx * sn + lz * c, heading: state.heading });
  // The vehicle's own box is inactive while driven and comes back on exit:
  // the spot must be clear of it too, or the player starts inside it.
  const own: CollisionWall = { id: "exit-own", active: true, bounds: { minX: 0, maxX: 0, minZ: 0, maxZ: 0 } };
  setOrientedWall(own, state.x, state.z, vehicleHalfWidth(model), VEHICLE_MODELS[model].length * 0.5, state.heading);
  walls = [...walls, own];
  const side = Math.max(EXIT_SIDE_OFFSET - 1, mount[0], vehicleHalfWidth(model) + PLAYER_RADIUS + 0.05);
  // Driver's door first, then the passenger side, then a step further out,
  // then behind and in front: a player is never silently kept in the seat.
  const candidates = [
    at(side, mount[2]), at(-side, mount[2]),
    at(side + 0.6, mount[2]), at(-side - 0.6, mount[2]),
    at(side, mount[2] - 1.2), at(-side, mount[2] - 1.2),
    at(0, -(EXIT_SIDE_OFFSET + 1.2)), at(0, EXIT_SIDE_OFFSET + 1.4),
  ];
  for (const p of candidates) {
    if (p.x >= CITY_BOUNDS.minX + PLAYER_RADIUS && p.x <= CITY_BOUNDS.maxX - PLAYER_RADIUS && p.z >= CITY_BOUNDS.minZ + PLAYER_RADIUS && p.z <= CITY_BOUNDS.maxZ - PLAYER_RADIUS && !isPointBlocked({ x: p.x, z: p.z }, PLAYER_RADIUS, walls)) {
      return p;
    }
  }
  return null;
}
