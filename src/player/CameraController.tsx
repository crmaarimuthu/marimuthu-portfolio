"use client";

import { useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { InputState } from "@/engine/input/InputManager";
import type { PlayerTransform } from "./playerMovement";
import { isIndoorZone, resolveOfficeZone } from "@/world/office/officeLayout";
import { isPointBlocked, type CollisionWall } from "@/world/office/collision";
import { useVehicleStore } from "@/state/useVehicleStore";

const OUTDOOR_DISTANCE = 4.9;
const INDOOR_DISTANCE = 3.3;
const LOOK_HEIGHT = 1.3;
const DAMPING = 8;
const TARGET_DAMPING = 12;
const VEHICLE_DISTANCE = 8.4;
const VEHICLE_LOOK_HEIGHT = 1.65;

const DEFAULT_PITCH = THREE.MathUtils.degToRad(24);
const MIN_PITCH = THREE.MathUtils.degToRad(-15); // looking up
const MAX_PITCH = THREE.MathUtils.degToRad(75); // looking down

/** Radians of camera rotation per pixel of raw look delta (mouse movementX/Y or touch drag). */
const LOOK_SENSITIVITY = 0.0025;

/**
 * Full free-look third-person orbit camera: yaw/pitch are driven by
 * `InputState.lookDeltaX/Y` (mouse pointer-lock movement on desktop,
 * touch-drag on mobile — see MouseLookController.tsx/TouchLookArea.tsx)
 * and are held in local refs, independent of the player's own heading.
 * `getCameraYaw` is exposed so player movement can be camera-relative
 * (see playerMovement.ts) — pushing "forward" always means "away from
 * wherever the camera is currently looking," the standard third-person
 * convention, rather than a fixed world axis.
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
  const { camera } = useThree();
  const yawRef = useRef(0);
  const pitchRef = useRef(DEFAULT_PITCH);
  const initializedRef = useRef(false);
  const smoothedTargetRef = useRef(new THREE.Vector3());
  const tmpTargetRef = useRef(new THREE.Vector3());
  const tmpPositionRef = useRef(new THREE.Vector3());
  const freeLookTimer = useRef(0);
  const cameraModeRef = useRef<"foot" | "drive">("foot");

  useFrame((_, dt) => {
    const t = getTransform();
    const input = getInputState();

    if (!initializedRef.current) {
      // Start the camera behind the player's initial facing, then hand
      // control over to free look from here on.
      yawRef.current = t.heading;
      initializedRef.current = true;
      smoothedTargetRef.current.set(t.x, LOOK_HEIGHT, t.z);
      camera.position.set(t.x, LOOK_HEIGHT + OUTDOOR_DISTANCE * Math.sin(DEFAULT_PITCH),
        t.z - OUTDOOR_DISTANCE * Math.cos(DEFAULT_PITCH));
    }

    yawRef.current -= input.lookDeltaX * LOOK_SENSITIVITY;
    pitchRef.current = THREE.MathUtils.clamp(
      pitchRef.current + input.lookDeltaY * LOOK_SENSITIVITY,
      MIN_PITCH,
      MAX_PITCH,
    );

    const driving = useVehicleStore.getState().drivingVehicleId !== null;
    const cameraMode = driving ? "drive" : "foot";
    if (cameraModeRef.current !== cameraMode) {
      cameraModeRef.current = cameraMode;
      if (driving) yawRef.current = t.heading;
    }
    if (Math.abs(input.lookDeltaX) + Math.abs(input.lookDeltaY) > 0) freeLookTimer.current = 2;
    else freeLookTimer.current = Math.max(0, freeLookTimer.current - dt);
    if (driving && freeLookTimer.current === 0) {
      const delta = ((t.heading - yawRef.current + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
      yawRef.current += delta * (1 - Math.exp(-1.8 * Math.min(dt, 0.1)));
    }
    onYawChange?.(yawRef.current);
    const indoor = !driving && isIndoorZone(resolveOfficeZone(t.x, t.z));
    const distance = driving ? VEHICLE_DISTANCE : indoor ? INDOOR_DISTANCE : OUTDOOR_DISTANCE;

    const yaw = yawRef.current;
    const pitch = pitchRef.current;
    const horizontal = distance * Math.cos(pitch);
    const vertical = distance * Math.sin(pitch);

    // Reuse vectors instead of allocating every frame.
    const lookHeight = driving ? VEHICLE_LOOK_HEIGHT : LOOK_HEIGHT;
    const target = tmpTargetRef.current.set(t.x, lookHeight, t.z);
    const desiredPos = tmpPositionRef.current.set(
      t.x - Math.sin(yaw) * horizontal,
      lookHeight + vertical,
      t.z - Math.cos(yaw) * horizontal,
    );

    if (!Number.isFinite(target.x + target.y + target.z)) return;
    // Conservative planar camera obstruction check using authoritative walls.
    for (let fraction = 0.05; fraction <= 1.001; fraction += 0.05) {
      const point = { x: THREE.MathUtils.lerp(target.x, desiredPos.x, fraction), z: THREE.MathUtils.lerp(target.z, desiredPos.z, fraction) };
      if (isPointBlocked(point, 0.18, collisionWalls)) {
        desiredPos.lerpVectors(target, desiredPos, Math.max(0.025, fraction - 0.05));
        break;
      }
    }
    if (reducedMotion || !Number.isFinite(camera.position.x) ||
        !Number.isFinite(camera.position.y) || !Number.isFinite(camera.position.z)) {
      camera.position.copy(desiredPos);
      smoothedTargetRef.current.copy(target);
    } else if (initializedRef.current) {
      camera.position.lerp(desiredPos, 1 - Math.exp(-DAMPING * Math.min(dt, 0.1)));
      smoothedTargetRef.current.lerp(target, 1 - Math.exp(-TARGET_DAMPING * Math.min(dt, 0.1)));
    }
    if (isPointBlocked(camera.position, 0.18, collisionWalls)) camera.position.copy(desiredPos);
    camera.lookAt(smoothedTargetRef.current);
  });

  return null;
}
