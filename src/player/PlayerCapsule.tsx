"use client";

import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { InputState } from "@/engine/input/InputManager";
import {
  createLocomotionState,
  gaitFor,
  slideVelocityAlongContact,
  stepLocomotion,
  type LocomotionState,
  type PlayerTransform,
} from "./playerMovement";
import { nextAnimationState, type PlayerAnimationState } from "./animationState";
import { PLAYER_RADIUS, SEAT_TRANSITION_DURATION_SEC } from "./PlayerConfig";
import { resolveWallCollisions, type CollisionWall } from "@/world/office/collision";
import { useOfficeStore } from "@/state/useOfficeStore";
import { useNpcStore } from "@/state/useNpcStore";
import { useGameStore } from "@/state/useGameStore";
import { PersonAvatar } from "@/characters/avatar/PersonAvatar";
import { FixedStepper, lerp, lerpAngle } from "@/engine/core/fixedStep";
import { worldEvents } from "@/engine/core/worldEvents";
import { groundHeightAt } from "@/world/terrain/terrain";

const MOVING_ANIM_STATES = new Set<PlayerAnimationState>(["WALK", "RUN"]);

/** Shared read-only view of the simulated player for HUD/audio/debug. */
export const playerRuntime = {
  locomotion: createLocomotionState(),
  speed: 0,
};

/**
 * On-foot player. Locomotion is simulated at a fixed 120 Hz step
 * (stepLocomotion: acceleration, gait speeds, jump/landing) and the
 * rendered transform is interpolated between the last two steps, so
 * movement is identical at 30, 60 or 144 Hz displays and free of
 * frame-time jitter.
 */
export function PlayerCapsule({
  getInputState,
  getCameraYaw,
  collisionWalls = [],
  onTransformChange,
  onAnimationStateChange,
  consumeTeleport,
}: {
  getInputState: () => InputState;
  getCameraYaw?: () => number;
  collisionWalls?: CollisionWall[];
  onTransformChange?: (t: PlayerTransform) => void;
  onAnimationStateChange?: (s: PlayerAnimationState) => void;
  /** Polled once per frame; a non-null result repositions the player instantly. */
  consumeTeleport?: () => PlayerTransform | null;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const simRef = useRef<LocomotionState>(createLocomotionState());
  /** Latched "in a jump/fall" flag for the avatar: set by a jump or >0.12 s off the ground, cleared on landing (a kerb step-down is not a jump). */
  const airRef = useRef({ active: false, offGround: 0 });
  const prevRef = useRef<LocomotionState>(createLocomotionState());
  const renderRef = useRef<PlayerTransform>({ x: 0, z: 0, heading: 0 });
  const stepperRef = useRef(new FixedStepper(1 / 120, 10));
  const animStateRef = useRef<PlayerAnimationState>("IDLE");
  const seatAnchorRef = useRef<PlayerTransform>({ x: 0, z: 0, heading: 0 });
  const transitionStartRef = useRef<PlayerTransform>({ x: 0, z: 0, heading: 0 });
  const transitionElapsedRef = useRef(0);
  const isMovingRef = useRef(false);
  const speedRef = useRef(0);
  const renderYRef = useRef(0);
  const pendingJumpRef = useRef(false);

  const locomotionState = useOfficeStore((s) => s.chair.playerState);
  const dialogueActive = useNpcStore((s) => s.dialogue !== null);
  const pendingTransition = useOfficeStore((s) => s.pendingTransition);
  const storeAnimationState = useOfficeStore((s) => s.playerAnimationState);
  const completeSitTransition = useOfficeStore((s) => s.completeSitTransition);
  const completeStandTransition = useOfficeStore((s) => s.completeStandTransition);
  const firstPerson = useGameStore((s) => s.footCamera === "first");

  useEffect(() => {
    if (!pendingTransition) return;
    transitionStartRef.current = { ...renderRef.current };
    transitionElapsedRef.current = 0;
    if (pendingTransition.kind === "toSit") seatAnchorRef.current = { ...pendingTransition.target };
  }, [pendingTransition]);

  const setAnim = (next: PlayerAnimationState) => {
    if (next !== animStateRef.current) {
      animStateRef.current = next;
      onAnimationStateChange?.(next);
    }
  };

  const snapTo = (t: PlayerTransform) => {
    const fresh = { ...createLocomotionState(t), y: groundHeightAt(t.x, t.z), crouching: simRef.current.crouching };
    simRef.current = fresh;
    prevRef.current = { ...fresh };
    stepperRef.current.reset();
  };

  useFrame((_, frameDt) => {
    const dt = Math.min(Math.max(frameDt, 0), 0.1);
    const teleport = consumeTeleport?.();
    if (teleport) snapTo(teleport);

    const game = useGameStore.getState();
    const input = getInputState();
    if (input.jumpPressed) pendingJumpRef.current = true;

    if (locomotionState === "NORMAL" && !dialogueActive && !game.paused) {
      if (input.crouchTogglePressed) {
        simRef.current = { ...simRef.current, crouching: !simRef.current.crouching };
        game.setCrouching(simRef.current.crouching);
      }
      const cameraYaw = getCameraYaw?.() ?? 0;
      const alpha = stepperRef.current.advance(dt, (h) => {
        prevRef.current = simRef.current;
        const result = stepLocomotion(
          simRef.current,
          { ...input, jumpPressed: pendingJumpRef.current },
          h,
          cameraYaw,
          { firstPerson, groundY: groundHeightAt(simRef.current.x, simRef.current.z) },
        );
        pendingJumpRef.current = false;
        const proposed = result.state;
        const resolved = resolveWallCollisions(proposed, PLAYER_RADIUS, collisionWalls);
        simRef.current = slideVelocityAlongContact(proposed, proposed, resolved);
        if (result.landedImpact > 3) worldEvents.emit("player-land", { impact: result.landedImpact });
        if (result.jumped) worldEvents.emit("player-jump", {});
        const air = airRef.current;
        air.offGround = simRef.current.grounded ? 0 : air.offGround + h;
        if (result.jumped || air.offGround > 0.12) air.active = true;
        if (simRef.current.grounded) air.active = false;
      });
      const a = prevRef.current, b = simRef.current;
      renderRef.current = { x: lerp(a.x, b.x, alpha), z: lerp(a.z, b.z, alpha), heading: lerpAngle(a.heading, b.heading, alpha) };
      renderYRef.current = lerp(a.y, b.y, alpha);
      const speed = Math.hypot(b.vx, b.vz);
      speedRef.current = speed;
      const gait = gaitFor(speed, b.crouching);
      setAnim(nextAnimationState(animStateRef.current, gait !== "idle", gait === "sprint" || gait === "run"));
    } else {
      stepperRef.current.reset();
      speedRef.current = 0;
      simRef.current = { ...simRef.current, vx: 0, vz: 0, y: groundHeightAt(simRef.current.x, simRef.current.z), vy: 0, grounded: true };
      pendingJumpRef.current = false;
      if (locomotionState === "NORMAL") setAnim(nextAnimationState(animStateRef.current, false, false));
      renderYRef.current = simRef.current.y;
    }

    if (locomotionState === "TRANSITIONING" && pendingTransition) {
      transitionElapsedRef.current += dt;
      const progress = Math.min(1, transitionElapsedRef.current / SEAT_TRANSITION_DURATION_SEC);
      const t = progress * progress * (3 - 2 * progress);
      const start = transitionStartRef.current;
      const target = pendingTransition.target;
      renderRef.current = {
        x: THREE.MathUtils.lerp(start.x, target.x, t),
        z: THREE.MathUtils.lerp(start.z, target.z, t),
        heading: lerpAngle(start.heading, target.heading, t),
      };
      setAnim(storeAnimationState);
      if (t >= 1) {
        if (pendingTransition.kind === "toSit") completeSitTransition();
        else completeStandTransition();
      }
      snapTo(renderRef.current);
    } else if (locomotionState === "SEATED") {
      renderRef.current = { ...seatAnchorRef.current };
      setAnim(storeAnimationState);
      snapTo(renderRef.current);
    }

    isMovingRef.current = MOVING_ANIM_STATES.has(animStateRef.current);
    playerRuntime.locomotion = simRef.current;
    playerRuntime.speed = speedRef.current;

    if (groupRef.current) {
      groupRef.current.position.set(renderRef.current.x, renderYRef.current, renderRef.current.z);
      groupRef.current.rotation.y = renderRef.current.heading;
      // First person: the body would fill the near plane; hide it.
      groupRef.current.visible = !firstPerson;
    }
    onTransformChange?.(renderRef.current);
  });

  return (
    <group ref={groupRef}>
      <PersonAvatar
        variant="nathan"
        debugKey="player"
        getIsMoving={() => isMovingRef.current}
        getIsRunning={() => animStateRef.current === "RUN"}
        getLocomotionSpeed={() => speedRef.current}
        getJumpHeight={() => renderYRef.current}
        getCrouching={() => simRef.current.crouching}
        getAirborne={() => airRef.current.active}
      />
    </group>
  );
}
