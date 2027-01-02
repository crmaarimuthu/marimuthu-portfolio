"use client";
/* eslint-disable react-hooks/immutability -- R3F render resources (three.js lights, materials, camera, renderer) are imperative objects owned by this component and mutated in useFrame, outside React rendering; this is the documented react-three-fiber pattern. */

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { InputState } from "@/engine/input/InputManager";
import type { PlayerTransform } from "./playerMovement";
import { isIndoorZone, resolveOfficeZone } from "@/world/office/officeLayout";
import { useVehicleStore } from "@/state/useVehicleStore";
import { useGameStore } from "@/state/useGameStore";
import { useSettingsStore } from "@/state/useSettingsStore";
import type { CollisionWall } from "@/world/office/collision";
import { clearestBoomYaw, safeCameraFraction, squeezeBoom } from "./cameraCollision";
import { isInsideWalkableInterior } from "@/world/city/walkableLayout";
import { angleDelta, forwardVector } from "./cameraBasis";
import { applyZoom, orbitPosition, smoothDamp, speedFov } from "./cameraRig";
import { playerRuntime } from "./PlayerCapsule";
import { vehicleRuntime } from "@/vehicles/vehicleRuntime";
import { hoodCamera } from "@/vehicles/seatTargets";
import { worldEvents } from "@/engine/core/worldEvents";

const LOOK_HEIGHT = 1.45;
const CROUCH_LOOK_HEIGHT = 1.0;
const EYE_HEIGHT = 1.63;
const CROUCH_EYE_HEIGHT = 1.1;
const INDOOR_MAX_DISTANCE = 3.1;
const SHOULDER_OFFSET = 0.32;
const DEFAULT_PITCH = THREE.MathUtils.degToRad(16);
const MIN_PITCH = THREE.MathUtils.degToRad(-35); // looking up
const MAX_PITCH = THREE.MathUtils.degToRad(70); // looking down
const FP_MIN_PITCH = THREE.MathUtils.degToRad(-80);
const FP_MAX_PITCH = THREE.MathUtils.degToRad(80);
/** Radians per pixel of raw look delta at sensitivity 1. */
const LOOK_SENSITIVITY = 0.0023;
const VEHICLE_RIGS = {
  chase: { distance: 6.6, height: 1.6, pitch: THREE.MathUtils.degToRad(11) },
  far: { distance: 10.5, height: 2.2, pitch: THREE.MathUtils.degToRad(15) },
  hood: { distance: 0, height: 1.22, pitch: THREE.MathUtils.degToRad(2) },
} as const;
const CINEMATIC_IDLE_SEC = 45;
/**
 * Booms shorter than these are lifted rather than left at head or body
 * height: the box truck's half-length is 3.3 m, and below 1.5 m on foot the
 * lens would sit in the shoulders.
 */
export const MIN_VEHICLE_BOOM = 3.6;
export const MIN_FOOT_BOOM = 1.5;
/** Metres of rise per metre the boom is short of the minimum. */
const VEHICLE_LIFT = 1.2;
const FOOT_LIFT = 0.9;
/** Highest rise (m): on foot it stays under a 2.7 m interior ceiling. */
const VEHICLE_MAX_RISE = 4;
const FOOT_MAX_RISE = 0.8;

export interface CameraRuntime {
  yaw: number;
  pitch: number;
  mode: string;
  /** Debug/photo override (WorldDebugBridge): fixed eye and target, world metres. */
  override: { position: [number, number, number]; target: [number, number, number] } | null;
  /** Last boom test (debug: which wall pulls the lens in). */
  boom: { pivot: { x: number; y: number; z: number }; desired: { x: number; y: number; z: number }; safe: number; walls: readonly CollisionWall[] };
}
export const cameraRuntime: CameraRuntime = {
  yaw: 0, pitch: DEFAULT_PITCH, mode: "third", override: null,
  boom: { pivot: { x: 0, y: 0, z: 0 }, desired: { x: 0, y: 0, z: 0 }, safe: 1, walls: [] },
};

/**
 * Camera system: third-person orbit (zoom, shoulder offset), first-person,
 * vehicle chase / far / hood cameras, and an idle cinematic orbit.
 *  - Rotation is applied directly from input (no rotational lag = no
 *    "swimming"); *position* follows a critically damped spring.
 *  - Boom collision uses a swept AABB test against the same walls as the
 *    player, and the lens is kept above the ground.
 *  - Long jumps (teleport, vehicle enter/exit) snap instead of streaking.
 */
export function CameraController({
  getTransform,
  getInputState,
  onYawChange,
  reducedMotion = false,
  collisionWalls = [],
}: {
  getTransform: () => PlayerTransform;
  getInputState: () => InputState;
  onYawChange?: (yaw: number) => void;
  reducedMotion?: boolean;
  collisionWalls?: CollisionWall[];
}) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const yawRef = useRef(0);
  const pitchRef = useRef(DEFAULT_PITCH);
  const initializedRef = useRef(false);
  const pivotRef = useRef(new THREE.Vector3());
  const pivotVel = useRef({ x: { v: 0 }, y: { v: 0 }, z: { v: 0 } });
  const distanceRef = useRef(4.2);
  const zoomTargetRef = useRef(4.2);
  const freeLookRef = useRef(0);
  const idleRef = useRef(0);
  const shakeRef = useRef(0);
  const prevDrivingRef = useRef(false);
  /** Seconds left in which the on-foot yaw is re-aimed after stepping out (the exit teleport lands some frames later). */
  const exitAimRef = useRef(0);
  const tmpTarget = useRef(new THREE.Vector3());
  const tmpPos = useRef(new THREE.Vector3());
  const lookAt = useRef(new THREE.Vector3());

  useEffect(() => {
    const offLand = worldEvents.on("player-land", ({ impact }) => { shakeRef.current = Math.max(shakeRef.current, Math.min(0.12, impact * 0.012)); });
    const offHit = worldEvents.on("vehicle-impact", ({ speed }) => { shakeRef.current = Math.max(shakeRef.current, Math.min(0.35, speed * 0.025)); });
    return () => { offLand(); offHit(); };
  }, []);

  useFrame((_, frameDt) => {
    const dt = Math.min(Math.max(frameDt, 0), 0.1);
    const t = getTransform();
    if (![t.x, t.z, t.heading].every(Number.isFinite)) return;
    const input = getInputState();
    const settings = useSettingsStore.getState();
    const game = useGameStore.getState();
    const driving = useVehicleStore.getState().drivingVehicleId !== null;
    const crouching = playerRuntime.locomotion.crouching;
    const firstPerson = !driving && game.footCamera === "first";
    const hood = driving && game.vehicleCamera === "hood";

    if (input.cameraTogglePressed) game.cycleCamera(driving);

    if (!initializedRef.current) {
      yawRef.current = t.heading;
      initializedRef.current = true;
      pivotRef.current.set(t.x, LOOK_HEIGHT, t.z);
    }

    // --- Look input.
    const sens = LOOK_SENSITIVITY * settings.mouseSensitivity;
    const lookX = input.lookDeltaX, lookY = input.lookDeltaY * (settings.invertY ? -1 : 1);
    const looked = Math.abs(lookX) + Math.abs(lookY) > 0.01;
    yawRef.current -= lookX * sens;
    const pitchMin = firstPerson || hood ? FP_MIN_PITCH : MIN_PITCH;
    const pitchMax = firstPerson || hood ? FP_MAX_PITCH : MAX_PITCH;
    pitchRef.current = THREE.MathUtils.clamp(pitchRef.current + lookY * sens, pitchMin, pitchMax);

    const anyInput = looked || input.moveX !== 0 || input.moveY !== 0 || input.zoomDelta !== 0;
    idleRef.current = anyInput || driving ? 0 : idleRef.current + dt;
    const cinematic = !driving && !firstPerson && !reducedMotion && idleRef.current > CINEMATIC_IDLE_SEC;

    if (input.resetCameraPressed) {
      yawRef.current = t.heading;
      pitchRef.current = driving ? VEHICLE_RIGS.chase.pitch : DEFAULT_PITCH;
    }

    // Entering a vehicle: swing behind it.
    if (driving !== prevDrivingRef.current) {
      prevDrivingRef.current = driving;
      yawRef.current = t.heading;
      pitchRef.current = driving ? VEHICLE_RIGS.chase.pitch : DEFAULT_PITCH;
      freeLookRef.current = 0;
      exitAimRef.current = driving ? 0 : 0.6;
    }
    // Stepping out: the car is right beside the player, and a boom through
    // it would collapse into the player's shoulder. Swing to the open side.
    if (looked) exitAimRef.current = 0;
    if (exitAimRef.current > 0 && !firstPerson) {
      exitAimRef.current -= dt;
      const pivotY = (crouching ? CROUCH_LOOK_HEIGHT : LOOK_HEIGHT) + playerRuntime.locomotion.y;
      yawRef.current = clearestBoomYaw({ x: t.x, y: pivotY, z: t.z }, t.heading, pitchRef.current, zoomTargetRef.current, collisionWalls, SHOULDER_OFFSET * Math.min(1, zoomTargetRef.current / 3));
    }

    // --- Vehicle auto-alignment after free-look.
    freeLookRef.current = looked ? 1.6 : Math.max(0, freeLookRef.current - dt);
    if (driving && freeLookRef.current <= 0) {
      const speed = Math.abs(vehicleRuntime.speed);
      // Reversing: keep looking forward over the bonnet rather than flipping.
      const alignRate = 2.2 + Math.min(3, speed * 0.12);
      yawRef.current += angleDelta(yawRef.current, t.heading) * (1 - Math.exp(-alignRate * dt));
      const rig = VEHICLE_RIGS[game.vehicleCamera];
      pitchRef.current += (rig.pitch - pitchRef.current) * (1 - Math.exp(-1.5 * dt));
    }
    if (cinematic) yawRef.current += dt * 0.12;

    // --- Zoom.
    zoomTargetRef.current = applyZoom(zoomTargetRef.current, input.zoomDelta);
    const indoor = !driving && (isIndoorZone(resolveOfficeZone(t.x, t.z)) || isInsideWalkableInterior(t.x, t.z));
    let distance = zoomTargetRef.current;
    if (indoor) distance = Math.min(distance, INDOOR_MAX_DISTANCE);
    if (cinematic) distance = 7.5;
    if (driving) distance = VEHICLE_RIGS[game.vehicleCamera].distance;
    if (firstPerson) distance = 0;
    distanceRef.current += (distance - distanceRef.current) * (1 - Math.exp(-8 * dt));
    if (Math.abs(distanceRef.current - distance) > 6) distanceRef.current = distance;

    // --- Pivot follow (critically damped spring on position).
    const hoodRig = hood ? hoodCamera(vehicleRuntime.model) : null;
    const pivotHeight = hoodRig ? hoodRig.height
      : driving ? VEHICLE_RIGS[game.vehicleCamera].height
      : firstPerson ? (crouching ? CROUCH_EYE_HEIGHT : EYE_HEIGHT)
      : crouching ? CROUCH_LOOK_HEIGHT : LOOK_HEIGHT;
    const target = tmpTarget.current.set(t.x, pivotHeight + (driving ? vehicleRuntime.y : playerRuntime.locomotion.y), t.z);
    if (hoodRig) {
      const f = forwardVector(t.heading);
      target.x += f.x * hoodRig.forward;
      target.z += f.z * hoodRig.forward;
    }
    const snap = pivotRef.current.distanceTo(target) > 10 || reducedMotion || firstPerson || hood;
    if (snap) {
      pivotRef.current.copy(target);
      pivotVel.current.x.v = pivotVel.current.y.v = pivotVel.current.z.v = 0;
    } else {
      const smooth = driving ? 0.09 : 0.06;
      pivotRef.current.x = smoothDamp(pivotRef.current.x, target.x, pivotVel.current.x, smooth, dt);
      pivotRef.current.y = smoothDamp(pivotRef.current.y, target.y, pivotVel.current.y, smooth * 1.6, dt);
      pivotRef.current.z = smoothDamp(pivotRef.current.z, target.z, pivotVel.current.z, smooth, dt);
    }

    // --- Place the lens.
    const yaw = yawRef.current;
    const pitch = pitchRef.current;
    const pivot = pivotRef.current;
    let pos: { x: number; y: number; z: number };
    if (firstPerson || hood) {
      pos = { x: pivot.x, y: pivot.y, z: pivot.z };
      const f = forwardVector(yaw);
      lookAt.current.set(pivot.x + f.x * Math.cos(pitch), pivot.y - Math.sin(pitch), pivot.z + f.z * Math.cos(pitch));
    } else {
      // Over-the-shoulder offset on foot (camera-right), none in vehicles.
      const shoulder = driving || cinematic ? 0 : SHOULDER_OFFSET * Math.min(1, distanceRef.current / 3);
      const rx = -Math.cos(yaw), rz = Math.sin(yaw);
      const focus = { x: pivot.x + rx * shoulder, y: pivot.y, z: pivot.z + rz * shoulder };
      pos = orbitPosition(focus, yaw, pitch, distanceRef.current);
      // Boom collision against walls, measured from the true pivot.
      const desired = tmpPos.current.set(pos.x, pos.y, pos.z);
      const safe = safeCameraFraction(pivot, desired, collisionWalls);
      const b = cameraRuntime.boom;
      b.pivot.x = pivot.x; b.pivot.y = pivot.y; b.pivot.z = pivot.z;
      b.desired.x = desired.x; b.desired.y = desired.y; b.desired.z = desired.z;
      b.safe = safe; b.walls = collisionWalls;
      let focusWeight = 1;
      if (safe < 1) {
        // Stay on the near side of the wall; if that is too close, rise and
        // look down rather than sit in the car body or the player's head.
        const lens = squeezeBoom(pivot, desired, safe, driving ? MIN_VEHICLE_BOOM : MIN_FOOT_BOOM, driving ? VEHICLE_LIFT : FOOT_LIFT, driving ? VEHICLE_MAX_RISE : FOOT_MAX_RISE);
        desired.set(lens.x, lens.y, lens.z);
        focusWeight = lens.focus;
      }
      pos = { x: desired.x, y: Math.max(0.3, desired.y), z: desired.z };
      lookAt.current.set(pivot.x + (focus.x - pivot.x) * focusWeight, focus.y, pivot.z + (focus.z - pivot.z) * focusWeight);
    }

    // --- Shake (landings, crashes).
    if (shakeRef.current > 0.001 && !reducedMotion) {
      const s = shakeRef.current;
      const time = performance.now() * 0.001;
      pos.x += Math.sin(time * 47) * s * 0.3;
      pos.y += Math.sin(time * 61 + 1.3) * s * 0.4;
      shakeRef.current *= Math.exp(-7 * dt);
    }
    camera.position.set(pos.x, pos.y, pos.z);
    camera.lookAt(lookAt.current);
    const o = cameraRuntime.override;
    if (o) {
      camera.position.set(...o.position);
      camera.lookAt(o.target[0], o.target[1], o.target[2]);
    }

    // --- Field of view.
    const baseFov = settings.fieldOfView;
    const fov = driving && !hood ? speedFov(baseFov, vehicleRuntime.speed) : baseFov;
    const nextFov = camera.fov + (fov - camera.fov) * (1 - Math.exp(-4 * dt));
    if (Math.abs(nextFov - camera.fov) > 0.01) {
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }
    const near = firstPerson || hood ? 0.05 : 0.1;
    if (camera.near !== near) {
      camera.near = near;
      camera.updateProjectionMatrix();
    }

    cameraRuntime.yaw = yaw;
    cameraRuntime.pitch = pitch;
    cameraRuntime.mode = driving ? game.vehicleCamera : cinematic ? "cinematic" : game.footCamera;
    onYawChange?.(yaw);
  });

  return null;
}
