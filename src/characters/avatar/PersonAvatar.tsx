"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useFBX, useTexture } from "@react-three/drei";
import * as THREE from "three";
import { SkeletonUtils } from "three-stdlib";
import { AVATAR_DEFINITIONS, type AvatarVariant } from "./avatarConfig";

/**
 * Renders one instance of a real Renderpeople human model (see
 * docs/ASSET_PIPELINE.md "Renderpeople asset attribution"). Each
 * instance gets its own cloned skeleton (`SkeletonUtils.clone` — a
 * plain `Object3D.clone()` does not correctly duplicate a skinned
 * mesh's skeleton/bind pose, so every avatar instance would otherwise
 * share and fight over one animation state) and its own
 * `AnimationMixer`.
 *
 * Each free model ships with exactly one baked animation clip — there
 * is no separate idle/sit/type/talk/celebrate clip available (see
 * docs/NPC_SYSTEM.md "Avatar variation"). Behaviour:
 * - `nativeClipMotion: "idle"` (Sophia) — the clip always loops; it's
 *   already a subtle idle performance appropriate for every state.
 * - `nativeClipMotion: "walk"` (Nathan) — the clip only advances while
 *   `isMoving` is true; otherwise the mixer is paused, holding
 *   whichever walk-cycle frame was last reached as a static standing
 *   pose. This is a documented, honest fallback — not a fabricated
 *   idle animation.
 */
export function PersonAvatar({
  variant,
  getIsMoving,
  getIsRunning,
  getLocomotionSpeed,
  getJumpHeight,
  tintColor = "#ffffff",
}: {
  variant: AvatarVariant;
  /**
   * A getter (not a plain boolean prop) — the parent tracks movement in
   * a ref updated every frame without re-rendering (see
   * docs/PLAYER_SYSTEM.md/docs/PERFORMANCE.md), so a plain prop would
   * only ever reflect the value from PersonAvatar's initial render.
   */
  getIsMoving: () => boolean;
  getIsRunning?: () => boolean;
  /** Actual collision-resolved horizontal speed, metres per second. */
  getLocomotionSpeed?: () => number;
  /** Player jump height; drives only a subtle airborne visual pose. */
  getJumpHeight?: () => number;
  tintColor?: string;
}) {
  const definition = AVATAR_DEFINITIONS[variant];
  const fbx = useFBX(definition.modelUrl);
  const texture = useTexture(definition.textureUrl);
  const cloned = useMemo(() => SkeletonUtils.clone(fbx) as THREE.Group, [fbx]);

  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const actionRef = useRef<THREE.AnimationAction | null>(null);
  const neutralRef = useRef<THREE.AnimationAction | null>(null);
  const visualRoot = useRef<THREE.Group>(null);
  const blendRef = useRef(0);
  const cadenceRef = useRef(1);
  const previousAirborneRef = useRef(false);
  const landingRef = useRef(0);

  useEffect(() => {
    // Clone rather than mutate the (drei-cached, potentially shared)
    // texture returned by useTexture — each avatar instance gets its
    // own texture object with the correct colorSpace set.
    const colorTexture = texture.clone();
    colorTexture.colorSpace = THREE.SRGBColorSpace;
    colorTexture.needsUpdate = true;

    cloned.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      child.castShadow = true;
      child.receiveShadow = false;
      child.material = new THREE.MeshStandardMaterial({
        map: colorTexture,
        color: tintColor,
        roughness: 0.85,
      });
    });

    const mixer = new THREE.AnimationMixer(cloned);
    mixerRef.current = mixer;

    const clip = fbx.animations[0];
    if (clip) {
      const action = mixer.clipAction(clip, cloned);
      action.play();
      actionRef.current = action;
      if (definition.nativeClipMotion === "walk") {
        // Keep a second, paused action sampled from an actual neutral-ish
        // frame of the licensed source clip. With only one source clip this
        // avoids snapping to the skeleton's unanimated T-pose at rest.
        const neutralClip = clip.clone();
        neutralClip.name = clip.name + "-rest-sample";
        const neutral = mixer.clipAction(neutralClip, cloned);
        neutral.play();
        neutral.time = Math.max(0, clip.duration * 0.12);
        neutral.paused = true;
        neutral.setEffectiveWeight(1);
        neutralRef.current = neutral;
        action.setEffectiveWeight(0);
        blendRef.current = 0;
      } else {
        action.setEffectiveWeight(1);
      }
    }

    return () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(cloned);
      cloned.traverse((child) => {
        if (child instanceof THREE.Mesh && child.material instanceof THREE.MeshStandardMaterial) child.material.dispose();
      });
      colorTexture.dispose();
      mixerRef.current = null;
      actionRef.current = null;
      neutralRef.current = null;
    };
  }, [cloned, fbx, texture, tintColor, definition.nativeClipMotion]);

  useFrame((_, dt) => {
    const h = Math.min(Math.max(dt, 0), 0.05);
    const mixer = mixerRef.current;
    const action = actionRef.current;
    if (!mixer || !action) return;
    if (definition.nativeClipMotion === "walk") {
      const moving = getIsMoving();
      const alpha = 1 - Math.exp(-11 * h);
      blendRef.current += ((moving ? 1 : 0) - blendRef.current) * alpha;
      const speed = getLocomotionSpeed?.() ?? (getIsRunning?.() ? 5.5 : 2.2);
      const cadence = THREE.MathUtils.clamp(speed / 2.2, 0.65, 2.25);
      cadenceRef.current += (cadence - cadenceRef.current) * alpha;
      action.setEffectiveTimeScale(cadenceRef.current);
      action.setEffectiveWeight(blendRef.current);
      neutralRef.current?.setEffectiveWeight(1 - blendRef.current);
    }
    mixer.update(h);

    const height = Math.max(0, getJumpHeight?.() ?? 0);
    const airborne = height > 0.015;
    if (previousAirborneRef.current && !airborne) landingRef.current = 0.11;
    previousAirborneRef.current = airborne;
    landingRef.current *= Math.exp(-14 * h);

    // Lightweight secondary movement on the parent, without modifying
    // the shared licensed skeleton or pretending to have a jump mocap clip.
    const root = visualRoot.current;
    if (root) {
      const moving = getIsMoving();
      const running = moving && Boolean(getIsRunning?.());
      const lean = airborne ? -0.08 : running ? 0.075 : moving ? 0.025 : 0;
      root.rotation.x += (lean - root.rotation.x) * (1 - Math.exp(-9 * h));
      root.scale.y = 1 - landingRef.current - (airborne ? 0.018 : 0);
      root.scale.x = 1 + landingRef.current * 0.3;
      root.scale.z = 1 + landingRef.current * 0.3;
    }
  });

  return <group ref={visualRoot}><primitive object={cloned} scale={definition.scale} /></group>;
}

export function preloadPersonAvatars(): void {
  for (const def of Object.values(AVATAR_DEFINITIONS)) {
    useFBX.preload(def.modelUrl);
  }
}
