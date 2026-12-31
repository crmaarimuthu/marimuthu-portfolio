"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { SkeletonUtils } from "three-stdlib";
import { AVATAR_DEFINITIONS, type AvatarVariant } from "./avatarConfig";
import { inPlaceClip, retargetClip, rigPrefix } from "./clipRetarget";

/**
 * Renders one instance of a real Renderpeople human model (see
 * docs/ASSET_PIPELINE.md "Renderpeople asset attribution"), converted from
 * FBX to a meshopt/WebP GLB (`tools/compress-models.mjs`: 34.9 MB → 0.9 MB
 * for both people).
 *
 * Each free model ships one motion-capture clip: Nathan walks, Sophia
 * idles. The rigs are identical apart from a name prefix, so every person
 * gets both clips (`clipRetarget.ts`) and blends idle → walk by speed,
 * with stride-matched playback rate (walk → run is the walk clip played
 * faster plus a forward lean; there is no run capture). Crouch and landing
 * are procedural layers on top. Each instance has its own cloned skeleton
 * (`SkeletonUtils.clone`) and `AnimationMixer`.
 */
export function PersonAvatar({
  variant,
  getIsMoving,
  getIsRunning,
  getLocomotionSpeed,
  getJumpHeight,
  getCrouching,
  tintColor = "#ffffff",
  idlePhase = 0,
}: {
  variant: AvatarVariant;
  /**
   * A getter (not a plain boolean prop) — the parent tracks movement in
   * a ref updated every frame without re-rendering, so a plain prop would
   * only ever reflect the value from PersonAvatar's initial render.
   */
  getIsMoving: () => boolean;
  getIsRunning?: () => boolean;
  /** Actual collision-resolved horizontal speed, metres per second. */
  getLocomotionSpeed?: () => number;
  /** Player jump height; drives only a subtle airborne visual pose. */
  getJumpHeight?: () => number;
  /** Crouch toggle: drives a procedural hip/knee/spine pose layered over the clip. */
  getCrouching?: () => boolean;
  tintColor?: string;
  /** 0..1 offset into the idle clip so standing crowds do not move in sync. */
  idlePhase?: number;
}) {
  const nathan = useGLTF(AVATAR_DEFINITIONS.nathan.modelUrl);
  const sophia = useGLTF(AVATAR_DEFINITIONS.sophia.modelUrl);
  const source = variant === "nathan" ? nathan : sophia;
  const definition = AVATAR_DEFINITIONS[variant];
  const cloned = useMemo(() => SkeletonUtils.clone(source.scene) as THREE.Group, [source]);
  const clips = useMemo(() => locomotionClips(variant, nathan, sophia), [variant, nathan, sophia]);

  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const walkRef = useRef<THREE.AnimationAction | null>(null);
  const idleRef = useRef<THREE.AnimationAction | null>(null);
  const visualRoot = useRef<THREE.Group>(null);
  const blendRef = useRef(0);
  const cadenceRef = useRef(1);
  const previousAirborneRef = useRef(false);
  const landingRef = useRef(0);
  const crouchRef = useRef(0);
  const appliedCrouchRef = useRef(0);
  const bonesRef = useRef<CrouchBones | null>(null);

  useEffect(() => {
    const owned: THREE.Material[] = [];
    cloned.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      child.castShadow = true;
      child.receiveShadow = false;
      child.frustumCulled = false;
      const src = child.material as THREE.MeshStandardMaterial;
      const mat = new THREE.MeshStandardMaterial({ map: src.map, color: tintColor, roughness: 0.82, metalness: 0 });
      owned.push(mat);
      child.material = mat;
    });

    bonesRef.current = findCrouchBones(cloned);
    const mixer = new THREE.AnimationMixer(cloned);
    mixerRef.current = mixer;
    if (clips) {
      const idle = mixer.clipAction(clips.idle, cloned);
      const walk = mixer.clipAction(clips.walk, cloned);
      idle.play();
      walk.play();
      idle.time = clips.idle.duration * (idlePhase % 1);
      idle.setEffectiveWeight(1);
      walk.setEffectiveWeight(0);
      idleRef.current = idle;
      walkRef.current = walk;
    }
    blendRef.current = 0;

    return () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(cloned);
      for (const m of owned) m.dispose();
      mixerRef.current = null;
      walkRef.current = null;
      idleRef.current = null;
    };
  }, [cloned, clips, tintColor, idlePhase]);

  useFrame((_, dt) => {
    const h = Math.min(Math.max(dt, 0), 0.05);
    const mixer = mixerRef.current;
    const walk = walkRef.current;
    const idle = idleRef.current;
    if (!mixer || !walk || !idle) return;
    const moving = getIsMoving();
    const alpha = 1 - Math.exp(-11 * h);
    blendRef.current += ((moving ? 1 : 0) - blendRef.current) * alpha;
    const speed = getLocomotionSpeed?.() ?? (getIsRunning?.() ? 3.9 : 1.6);
    // Stride-matched playback: the captured walk is ~1.45 m/s, so scaling its
    // rate by speed/1.45 keeps the feet planted instead of sliding.
    const cadence = THREE.MathUtils.clamp(speed / NATIVE_WALK_SPEED, 0.6, 3.2);
    cadenceRef.current += (cadence - cadenceRef.current) * alpha;
    walk.setEffectiveTimeScale(cadenceRef.current);
    walk.setEffectiveWeight(blendRef.current);
    idle.setEffectiveWeight(1 - blendRef.current);

    // Undo last frame's additive crouch first: bones the clip does not key
    // would otherwise accumulate the offset every frame.
    applyCrouchPose(bonesRef.current, -appliedCrouchRef.current);
    mixer.update(h);
    crouchRef.current += ((getCrouching?.() ? 1 : 0) - crouchRef.current) * (1 - Math.exp(-10 * h));
    applyCrouchPose(bonesRef.current, crouchRef.current);
    appliedCrouchRef.current = crouchRef.current;

    const height = Math.max(0, getJumpHeight?.() ?? 0);
    const airborne = height > 0.015;
    if (previousAirborneRef.current && !airborne) landingRef.current = 0.11;
    previousAirborneRef.current = airborne;
    landingRef.current *= Math.exp(-14 * h);

    const root = visualRoot.current;
    if (root) {
      const running = moving && Boolean(getIsRunning?.());
      const lean = airborne ? -0.08 : running ? 0.075 : moving ? 0.025 : 0;
      root.rotation.x += (lean - root.rotation.x) * (1 - Math.exp(-9 * h));
      root.position.y = -0.28 * crouchRef.current * (bonesRef.current ? 0.35 : 1);
      root.scale.y = 1 - landingRef.current - (airborne ? 0.018 : 0);
      root.scale.x = 1 + landingRef.current * 0.3;
      root.scale.z = 1 + landingRef.current * 0.3;
    }
  });

  return <group ref={visualRoot}><primitive object={cloned} scale={definition.scale} /></group>;
}

type GltfLike = { scene: THREE.Object3D; animations: THREE.AnimationClip[] };

const clipCache = new Map<string, { walk: THREE.AnimationClip; idle: THREE.AnimationClip }>();

function boneNames(root: THREE.Object3D): string[] {
  const names: string[] = [];
  root.traverse((o) => { if ((o as THREE.Bone).isBone) names.push(o.name); });
  return names;
}

function hipHeight(root: THREE.Object3D, prefix: string): number {
  const hip = root.getObjectByName(prefix + "hip");
  return hip ? Math.abs(hip.position.y) || 1 : 1;
}

/** Walk (Nathan's capture) and idle (Sophia's capture), both expressed on `variant`'s rig. */
function locomotionClips(variant: AvatarVariant, nathan: GltfLike, sophia: GltfLike) {
  const hit = clipCache.get(variant);
  if (hit) return hit;
  const nPrefix = rigPrefix(boneNames(nathan.scene));
  const sPrefix = rigPrefix(boneNames(sophia.scene));
  const walkSrc = nathan.animations[0];
  const idleSrc = sophia.animations[0];
  if (!nPrefix || !sPrefix || !walkSrc || !idleSrc) return null;
  const nHip = hipHeight(nathan.scene, nPrefix);
  const sHip = hipHeight(sophia.scene, sPrefix);
  const clips = variant === "nathan"
    ? {
        walk: inPlaceClip(walkSrc, nPrefix, "walk"),
        idle: retargetClip(idleSrc, { fromPrefix: sPrefix, toPrefix: nPrefix, hipScale: nHip / sHip, name: "idle" }),
      }
    : {
        walk: retargetClip(walkSrc, { fromPrefix: nPrefix, toPrefix: sPrefix, hipScale: sHip / nHip, name: "walk" }),
        idle: inPlaceClip(idleSrc, sPrefix, "idle"),
      };
  clipCache.set(variant, clips);
  return clips;
}

const NATIVE_WALK_SPEED = 1.45;

interface CrouchBones {
  thighs: THREE.Bone[];
  knees: THREE.Bone[];
  spine: THREE.Bone | null;
}

/** Locate leg/spine bones by common rig naming (Renderpeople/Mixamo/3ds Max biped). */
function findCrouchBones(root: THREE.Object3D): CrouchBones | null {
  const thighs: THREE.Bone[] = [];
  const knees: THREE.Bone[] = [];
  let spine: THREE.Bone | null = null;
  root.traverse((o) => {
    if (!(o as THREE.Bone).isBone) return;
    const n = o.name.toLowerCase();
    if (/(thigh|upleg|upperleg)/.test(n) && !/twist/.test(n)) thighs.push(o as THREE.Bone);
    else if (/(calf|shin|lowerleg|(?<!up)leg$)/.test(n) && !/twist/.test(n)) knees.push(o as THREE.Bone);
    else if (!spine && /spine/.test(n)) spine = o as THREE.Bone;
  });
  if (thighs.length < 2 || knees.length < 2) return null;
  return { thighs: thighs.slice(0, 2), knees: knees.slice(0, 2), spine };
}

const tmpQuat = new THREE.Quaternion();
const X_AXIS = new THREE.Vector3(1, 0, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);

function applyCrouchPose(bones: CrouchBones | null, amount: number): void {
  if (!bones || Math.abs(amount) < 0.001) return;
  // Bend axis differs between rigs; Renderpeople (3ds Max biped) bends legs about local Z.
  const axis = bones.thighs[0].name.toLowerCase().includes("bip") ? Z_AXIS : X_AXIS;
  for (const t of bones.thighs) t.quaternion.multiply(tmpQuat.setFromAxisAngle(axis, CROUCH_SIGN * 1.0 * amount));
  for (const k of bones.knees) k.quaternion.multiply(tmpQuat.setFromAxisAngle(axis, -CROUCH_SIGN * 1.6 * amount));
  if (bones.spine) bones.spine.quaternion.multiply(tmpQuat.setFromAxisAngle(axis, CROUCH_SIGN * 0.35 * amount));
}

/** Verified visually per rig (see docs/testing/VISUAL_COMPARISON.md). */
const CROUCH_SIGN = 1;

/** Exposed for the debug hook: list a model's bone names. */
export function listBoneNames(root: THREE.Object3D): string[] {
  const names: string[] = [];
  root.traverse((o) => { if ((o as THREE.Bone).isBone) names.push(o.name); });
  return names;
}

export function preloadPersonAvatars(): void {
  for (const def of Object.values(AVATAR_DEFINITIONS)) {
    useGLTF.preload(def.modelUrl);
  }
}
