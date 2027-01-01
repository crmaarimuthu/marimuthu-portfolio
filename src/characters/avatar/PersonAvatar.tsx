"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { SkeletonUtils } from "three-stdlib";
import { AVATAR_DEFINITIONS, type AvatarVariant } from "./avatarConfig";
import { inPlaceClip, retargetClip, rigPrefix } from "./clipRetarget";
import { buildMocapClip, loadMocap, type MocapFile } from "./mocapClips";
import { ballisticAirTime, jumpClipTime, locomotionWeights, strideRate } from "./locomotionBlend";
import { rotateBoneWorld, solveTwoBoneIK } from "./twoBoneIK";
import { GRAVITY, JUMP_SPEED } from "@/player/playerMovement";

/**
 * Renders one instance of a real Renderpeople human model (see
 * docs/ASSET_PIPELINE.md "Renderpeople asset attribution"), converted from
 * FBX to a meshopt/WebP GLB (`tools/compress-models.mjs`: 34.9 MB → 0.9 MB
 * for both people).
 *
 * Animation is all motion capture:
 *  - idle and walk: the two Renderpeople clips (Nathan walks, Sophia idles),
 *    shared between the rigs by `clipRetarget.ts`;
 *  - run, jump, crouch idle and crouch walk: CMU mocap retargeted offline
 *    (`mocapClips.ts`, tools/retarget-mocap.mjs).
 * `locomotionBlend.ts` mixes them by speed and crouch, with stride-matched
 * playback rates; the jump clip's flight is time-warped onto the game's
 * ballistic air time. Until the CMU file has loaded (or if it fails), run
 * is the walk played faster and crouch is a procedural leg bend.
 * Each instance has its own cloned skeleton (`SkeletonUtils.clone`) and
 * `AnimationMixer`.
 */
export function PersonAvatar({
  variant,
  getIsMoving,
  getIsRunning,
  getLocomotionSpeed,
  getJumpHeight,
  getCrouching,
  getAirborne,
  tintColor = "#ffffff",
  idlePhase = 0,
  debugKey,
  getSeatPose,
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
  /** Crouch toggle: blends to the crouch clips (procedural bend before they load). */
  getCrouching?: () => boolean;
  /** Not on the ground (jump or fall). Defaults to getJumpHeight() > 1.5 cm. */
  getAirborne?: () => boolean;
  tintColor?: string;
  /** 0..1 offset into the idle clip so standing crowds do not move in sync. */
  idlePhase?: number;
  /** Publish this instance's clip weights to `avatarRuntime[debugKey]` (browser tests). */
  debugKey?: string;
  /** Driving/riding: world-space seat targets, solved by IK after the clips (null on foot). */
  getSeatPose?: () => SeatPose | null;
}) {
  const nathan = useGLTF(AVATAR_DEFINITIONS.nathan.modelUrl);
  const sophia = useGLTF(AVATAR_DEFINITIONS.sophia.modelUrl);
  const source = variant === "nathan" ? nathan : sophia;
  const definition = AVATAR_DEFINITIONS[variant];
  const cloned = useMemo(() => SkeletonUtils.clone(source.scene) as THREE.Group, [source]);
  const mocap = useMocapFile();
  const clips = useMemo(() => locomotionClips(variant, nathan, sophia, mocap), [variant, nathan, sophia, mocap]);

  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const actionsRef = useRef<Actions | null>(null);
  const speedRef = useRef(0);
  const jumpRef = useRef<{ phase: "air" | "landed" | null; elapsed: number; weight: number }>({ phase: null, elapsed: 0, weight: 0 });
  const visualRoot = useRef<THREE.Group>(null);
  const blendRef = useRef(0);
  const cadenceRef = useRef(1);
  const previousAirborneRef = useRef(false);
  const landingRef = useRef(0);
  const crouchRef = useRef(0);
  const appliedCrouchRef = useRef(0);
  const bonesRef = useRef<CrouchBones | null>(null);
  const seatBonesRef = useRef<SeatBones | null>(null);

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
    seatBonesRef.current = findSeatBones(cloned);
    const mixer = new THREE.AnimationMixer(cloned);
    mixerRef.current = mixer;
    if (clips) {
      const make = (clip: THREE.AnimationClip | undefined) => {
        if (!clip) return null;
        const action = mixer.clipAction(clip, cloned);
        action.play();
        action.setEffectiveWeight(0);
        return action;
      };
      const actions: Actions = {
        idle: make(clips.idle)!,
        walk: make(clips.walk)!,
        run: make(clips.run),
        jump: make(clips.jump),
        crouchIdle: make(clips.crouchIdle),
        crouchWalk: make(clips.crouchWalk),
      };
      actions.idle.time = clips.idle.duration * (idlePhase % 1);
      actions.idle.setEffectiveWeight(1);
      if (actions.crouchIdle && clips.crouchIdle) actions.crouchIdle.time = clips.crouchIdle.duration * (idlePhase % 1);
      if (actions.jump) actions.jump.setEffectiveTimeScale(0);
      actionsRef.current = actions;
    }
    blendRef.current = 0;

    return () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(cloned);
      for (const m of owned) m.dispose();
      mixerRef.current = null;
      actionsRef.current = null;
    };
  }, [cloned, clips, tintColor, idlePhase]);

  useFrame((_, dt) => {
    const h = Math.min(Math.max(dt, 0), 0.05);
    const mixer = mixerRef.current;
    const actions = actionsRef.current;
    if (!mixer || !actions || !clips) return;
    const moving = getIsMoving();
    const alpha = 1 - Math.exp(-11 * h);
    blendRef.current += ((moving ? 1 : 0) - blendRef.current) * alpha;
    const rawSpeed = moving ? getLocomotionSpeed?.() ?? (getIsRunning?.() ? 3.9 : 1.6) : 0;
    speedRef.current += (rawSpeed - speedRef.current) * alpha;
    const speed = speedRef.current;
    crouchRef.current += ((getCrouching?.() ? 1 : 0) - crouchRef.current) * (1 - Math.exp(-10 * h));
    const mocapCrouch = Boolean(actions.crouchIdle && actions.crouchWalk);

    // Jump state: rising edge → air (time-warped flight), landing → recovery.
    const airborne = getAirborne ? getAirborne() : (getJumpHeight?.() ?? 0) > 0.015;
    const jump = jumpRef.current;
    if (airborne && jump.phase !== "air") { jump.phase = "air"; jump.elapsed = 0; }
    else if (!airborne && jump.phase === "air") { jump.phase = "landed"; jump.elapsed = 0; landingRef.current = 0.11; }
    else jump.elapsed += h;
    const jc = clips.jumpTiming;
    if (jump.phase === "landed" && (!jc || jump.elapsed > jc.duration - jc.land)) jump.phase = null;
    const jumpTarget = actions.jump && jc && jump.phase ? (jump.phase === "air" ? 1 : 1 - Math.min(1, jump.elapsed / Math.min(0.35, jc.duration - jc.land))) : 0;
    jump.weight += (jumpTarget - jump.weight) * (1 - Math.exp(-(jumpTarget > jump.weight ? 30 : 12) * h));
    if (actions.jump && jc && jump.phase) actions.jump.time = jumpClipTime(jump.phase, jump.elapsed, jc, AIR_TIME);

    const w = locomotionWeights(speed, mocapCrouch ? crouchRef.current : 0, Boolean(actions.run));
    const ground = 1 - jump.weight;
    actions.idle.setEffectiveWeight(w.idle * ground);
    actions.walk.setEffectiveWeight(w.walk * ground);
    // Stride-matched playback: the captured walk is ~1.45 m/s, so scaling its
    // rate by speed/1.45 keeps the feet planted instead of sliding.
    const cadence = THREE.MathUtils.clamp(speed / NATIVE_WALK_SPEED, 0.6, actions.run ? 2.0 : 3.2);
    cadenceRef.current += (cadence - cadenceRef.current) * alpha;
    actions.walk.setEffectiveTimeScale(cadenceRef.current);
    if (actions.run) {
      actions.run.setEffectiveWeight(w.run * ground);
      actions.run.setEffectiveTimeScale(strideRate(speed, clips.runSpeed, 0.75, 2.4));
    }
    if (actions.crouchIdle) actions.crouchIdle.setEffectiveWeight(w.crouchIdle * ground);
    if (actions.crouchWalk) {
      actions.crouchWalk.setEffectiveWeight(w.crouchWalk * ground);
      actions.crouchWalk.setEffectiveTimeScale(strideRate(speed, clips.crouchSpeed, 0.6, 2.0));
    }
    if (actions.jump) actions.jump.setEffectiveWeight(jump.weight);
    if (debugKey) {
      avatarRuntime[debugKey] = {
        mocap: Boolean(actions.run),
        speed: +speed.toFixed(2),
        weights: Object.fromEntries(Object.entries(actions).map(([k, a]) => [k, a ? +a.getEffectiveWeight().toFixed(3) : 0])),
        jumpPhase: jump.phase,
      };
    }

    // Fallback crouch (no mocap yet): undo last frame's additive bend first,
    // since bones the clip does not key would accumulate it.
    applyCrouchPose(bonesRef.current, -appliedCrouchRef.current);
    mixer.update(h);
    const procedural = mocapCrouch ? 0 : crouchRef.current;
    applyCrouchPose(bonesRef.current, procedural);
    appliedCrouchRef.current = procedural;

    const height = Math.max(0, getJumpHeight?.() ?? 0);
    const wasAirborne = previousAirborneRef.current;
    previousAirborneRef.current = airborne;
    if (wasAirborne && !airborne && !actions.jump) landingRef.current = 0.11;
    landingRef.current *= Math.exp(-14 * h);

    const root = visualRoot.current;
    if (root) {
      // Lean and squash only where no capture covers it.
      const running = moving && Boolean(getIsRunning?.());
      const lean = actions.run ? 0 : airborne && height > 0 ? -0.08 : running ? 0.075 : moving ? 0.025 : 0;
      root.rotation.x += (lean - root.rotation.x) * (1 - Math.exp(-9 * h));
      root.position.y = -0.28 * procedural * (bonesRef.current ? 0.35 : 1);
      const squash = actions.jump ? 0 : landingRef.current;
      root.scale.y = 1 - squash - (airborne && !actions.jump ? 0.018 : 0);
      root.scale.x = 1 + squash * 0.3;
      root.scale.z = 1 + squash * 0.3;
      root.position.x = 0;
      root.position.z = 0;
      // Seated (car) or astride (motorcycle): hips to the seat, then IK.
      const seat = getSeatPose?.();
      const reach = seat && seat.weight > 0.001 && seatBonesRef.current ? applySeatPose(root, seatBonesRef.current, seat) : null;
      if (debugKey) {
        avatarRuntime[debugKey].seat = seat ? +seat.weight.toFixed(3) : 0;
        avatarRuntime[debugKey].seatError = reach;
      }
    }
  });

  return <group ref={visualRoot}><primitive object={cloned} scale={definition.scale} /></group>;
}

type GltfLike = { scene: THREE.Object3D; animations: THREE.AnimationClip[] };

/** Debug view of avatars that set `debugKey` (read by WorldDebugBridge). */
export const avatarRuntime: Record<string, { mocap: boolean; speed: number; weights: Record<string, number>; jumpPhase: string | null; seat?: number; seatError?: SeatReachError | null }> = {};

/** After the seat IK: how far (m) each hand and foot ended from its target. */
export interface SeatReachError {
  handL: number; handR: number; footL: number; footR: number;
  /** Shoulder → hand target distance and the arm's length (upper + fore), m. */
  shoulderL: number; shoulderR: number; arm: number;
}

/**
 * World-space targets for a seated driver or a rider. `weight` blends
 * from the animated standing pose (0) to fully seated (1).
 */
export interface SeatPose {
  weight: number;
  kind: "car" | "bike";
  hip: THREE.Vector3;
  footL: THREE.Vector3;
  footR: THREE.Vector3;
  handL: THREE.Vector3;
  handR: THREE.Vector3;
  /** Vehicle basis in world space. */
  forward: THREE.Vector3;
  up: THREE.Vector3;
  /** Extra forward lean of the torso (radians): riding tuck, braking. */
  pitch: number;
  /** Extra sideways lean (radians, + toward the vehicle's right). */
  roll: number;
}

interface SeatBones {
  hip: THREE.Bone;
  spine: THREE.Bone | null;
  spine2: THREE.Bone | null;
  neck: THREE.Bone | null;
  legL: [THREE.Bone, THREE.Bone, THREE.Bone];
  legR: [THREE.Bone, THREE.Bone, THREE.Bone];
  armL: [THREE.Bone, THREE.Bone, THREE.Bone];
  armR: [THREE.Bone, THREE.Bone, THREE.Bone];
  /**
   * Pelvis, spine, neck and clavicles with their bind-pose local rotations.
   * The idle capture stands arms-crossed with a turned torso; solved from
   * that pose the right shoulder was 0.70 m from the wheel rim with a
   * 0.525 m arm (measured), so the hand stopped 15-17 cm short.
   */
  posture: { bone: THREE.Bone; rest: THREE.Quaternion }[];
}

/** Renderpeople names end in _hip, _spine_01, _upperleg_l, _lowerleg_l, _foot_l, _upperarm_l, _lowerarm_l, _hand_l. */
function findSeatBones(root: THREE.Object3D): SeatBones | null {
  const byEnd = new Map<string, THREE.Bone>();
  root.traverse((o) => {
    if (!(o as THREE.Bone).isBone) return;
    const m = /_(hip|spine_01|spine_02|spine_03|neck|head|shoulder_[lr]|upperleg_[lr]|lowerleg_[lr]|foot_[lr]|upperarm_[lr]|lowerarm_[lr]|hand_[lr])$/.exec(o.name);
    if (m && !byEnd.has(m[1])) byEnd.set(m[1], o as THREE.Bone);
  });
  const g = (k: string) => byEnd.get(k);
  const chain = (a: string, b: string, c: string): [THREE.Bone, THREE.Bone, THREE.Bone] | null => {
    const x = g(a), y = g(b), z = g(c);
    return x && y && z ? [x, y, z] : null;
  };
  const hip = g("hip");
  const legL = chain("upperleg_l", "lowerleg_l", "foot_l"), legR = chain("upperleg_r", "lowerleg_r", "foot_r");
  const armL = chain("upperarm_l", "lowerarm_l", "hand_l"), armR = chain("upperarm_r", "lowerarm_r", "hand_r");
  if (!hip || !legL || !legR || !armL || !armR) return null;
  const posture = bindPosture(root, ["hip", "spine_01", "spine_02", "spine_03", "neck", "head", "shoulder_l", "shoulder_r"].map(g));
  return { hip, spine: g("spine_01") ?? null, spine2: g("spine_02") ?? null, neck: g("neck") ?? null, legL, legR, armL, armR, posture };
}

/** Bind-pose local rotations of `bones`, from the skeleton's inverse bind matrices. */
function bindPosture(root: THREE.Object3D, bones: (THREE.Bone | undefined)[]): { bone: THREE.Bone; rest: THREE.Quaternion }[] {
  let sk: THREE.Skeleton | null = null;
  root.traverse((o) => {
    if (!sk && (o as THREE.SkinnedMesh).isSkinnedMesh) sk = (o as THREE.SkinnedMesh).skeleton;
  });
  const skeleton = sk as THREE.Skeleton | null;
  if (!skeleton) return [];
  const bindWorld = (b: THREE.Object3D) => {
    const i = skeleton.bones.indexOf(b as THREE.Bone);
    return i >= 0 ? skeleton.boneInverses[i].clone().invert() : null;
  };
  const out: { bone: THREE.Bone; rest: THREE.Quaternion }[] = [];
  const pos = new THREE.Vector3(), scl = new THREE.Vector3();
  for (const bone of bones) {
    if (!bone || !bone.parent) continue;
    const self = bindWorld(bone), parent = bindWorld(bone.parent);
    if (!self || !parent) continue;
    const rest = new THREE.Quaternion();
    parent.invert().multiply(self).decompose(pos, rest, scl);
    out.push({ bone, rest });
  }
  return out;
}

/** Most extra forward lean (rad) the seat pose may add to reach the wheel or grips. */
const MAX_REACH_LEAN = 0.6;

const seatTmp = { hip: new THREE.Vector3(), goal: new THREE.Vector3(), a: new THREE.Vector3(), b: new THREE.Vector3(), pole: new THREE.Vector3(), side: new THREE.Vector3(), shoulder: new THREE.Vector3() };

function applySeatPose(root: THREE.Group, bones: SeatBones, seat: SeatPose): SeatReachError {
  const w = Math.min(1, seat.weight);
  const t = seatTmp;
  // 0. Square the pelvis and torso (bind pose) before leaning and reaching.
  for (const { bone, rest } of bones.posture) bone.quaternion.slerp(rest, w);
  root.updateMatrixWorld(true);
  // 1. Hips onto the seat: shift the visual root by the world offset.
  bones.hip.getWorldPosition(t.hip);
  t.goal.copy(t.hip).lerp(seat.hip, w);
  if (root.parent) {
    t.a.copy(t.hip); root.parent.worldToLocal(t.a);
    t.b.copy(t.goal); root.parent.worldToLocal(t.b);
    root.position.add(t.b.sub(t.a));
  }
  root.updateMatrixWorld(true);
  // 2. Torso: lean forward (about the vehicle's left axis) and into turns.
  t.side.crossVectors(seat.up, seat.forward).normalize(); // vehicle left
  // Spread over two vertebrae so the back curves instead of hinging.
  const spines = [bones.spine, bones.spine2].filter((b): b is THREE.Bone => b !== null);
  const rest = spines.map((sp) => sp.quaternion.clone());
  const lean = (pitch: number) => {
    spines.forEach((sp, i) => sp.quaternion.copy(rest[i]));
    for (const sp of spines) rotateBoneWorld(sp, t.side, (pitch * w) / spines.length);
  };
  // Lean further forward only as much as it takes to bring the grips within
  // reach (88 % of the arm, elbows bent): bodies and seats differ per model.
  const arm = bones.armL[0].getWorldPosition(t.a).distanceTo(bones.armL[1].getWorldPosition(t.b))
    + bones.armL[1].getWorldPosition(t.a).distanceTo(bones.armL[2].getWorldPosition(t.b));
  t.goal.addVectors(seat.handL, seat.handR).multiplyScalar(0.5);
  const shortfall = () => {
    bones.armL[0].getWorldPosition(t.a);
    bones.armR[0].getWorldPosition(t.b);
    return t.a.add(t.b).multiplyScalar(0.5).distanceTo(t.goal) - 0.88 * arm;
  };
  let pitch = seat.pitch;
  lean(pitch);
  if (shortfall() > 0) {
    let lo = seat.pitch, hi = seat.pitch + MAX_REACH_LEAN;
    for (let i = 0; i < 6; i++) {
      const mid = (lo + hi) / 2;
      lean(mid);
      if (shortfall() > 0) lo = mid; else hi = mid;
    }
    pitch = hi;
    lean(pitch);
  }
  // Keep the gaze roughly level: the neck takes back most of the lean.
  if (bones.neck) rotateBoneWorld(bones.neck, t.side, -0.6 * pitch * w);
  for (const sp of spines) rotateBoneWorld(sp, seat.forward, (seat.roll * w) / spines.length);
  // 3. Legs: knees point forward and up.
  for (const [leg, foot] of [[bones.legL, seat.footL], [bones.legR, seat.footR]] as const) {
    leg[0].getWorldPosition(t.a);
    t.pole.copy(t.a).addScaledVector(seat.forward, 1).addScaledVector(seat.up, 0.5);
    solveTwoBoneIK(leg[0], leg[1], leg[2], foot, t.pole, w);
  }
  // 4. Arms: elbows down and out.
  for (const [arm, hand, sign] of [[bones.armL, seat.handL, 1], [bones.armR, seat.handR, -1]] as const) {
    arm[0].getWorldPosition(t.shoulder);
    t.pole.copy(t.shoulder).addScaledVector(t.side, 0.55 * sign).addScaledVector(seat.up, -0.6).addScaledVector(seat.forward, -0.15);
    solveTwoBoneIK(arm[0], arm[1], arm[2], hand, t.pole, w);
  }
  // 5. Residual reach error, for the browser checks.
  const gap = (bone: THREE.Bone, target: THREE.Vector3) => +bone.getWorldPosition(t.a).distanceTo(target).toFixed(3);
  return {
    handL: gap(bones.armL[2], seat.handL), handR: gap(bones.armR[2], seat.handR), footL: gap(bones.legL[2], seat.footL), footR: gap(bones.legR[2], seat.footR),
    shoulderL: gap(bones.armL[0], seat.handL), shoulderR: gap(bones.armR[0], seat.handR), arm: +arm.toFixed(3),
  };
}

interface Actions {
  idle: THREE.AnimationAction;
  walk: THREE.AnimationAction;
  run: THREE.AnimationAction | null;
  jump: THREE.AnimationAction | null;
  crouchIdle: THREE.AnimationAction | null;
  crouchWalk: THREE.AnimationAction | null;
}

interface LocomotionClips {
  idle: THREE.AnimationClip;
  walk: THREE.AnimationClip;
  run?: THREE.AnimationClip;
  jump?: THREE.AnimationClip;
  crouchIdle?: THREE.AnimationClip;
  crouchWalk?: THREE.AnimationClip;
  /** Captured travel speeds (m/s) for stride matching. */
  runSpeed: number;
  crouchSpeed: number;
  jumpTiming?: { takeoff: number; land: number; duration: number };
}

/** The game's ballistic air time for a standing jump (playerMovement.ts). */
const AIR_TIME = ballisticAirTime(JUMP_SPEED, GRAVITY);

const clipCache = new Map<string, LocomotionClips>();

/** The shared CMU clip file; null until loaded (or if it is missing). */
function useMocapFile(): MocapFile | null {
  const [file, setFile] = useState<MocapFile | null>(null);
  useEffect(() => {
    let live = true;
    void loadMocap().then((f) => {
      if (live) setFile(f);
    });
    return () => {
      live = false;
    };
  }, []);
  return file;
}

function boneNames(root: THREE.Object3D): string[] {
  const names: string[] = [];
  root.traverse((o) => { if ((o as THREE.Bone).isBone) names.push(o.name); });
  return names;
}

function hipHeight(root: THREE.Object3D, prefix: string): number {
  const hip = root.getObjectByName(prefix + "hip");
  return hip ? Math.abs(hip.position.y) || 1 : 1;
}

/**
 * Walk (Nathan's capture) and idle (Sophia's capture) on `variant`'s rig,
 * plus the CMU clips (retargeted onto Nathan; Sophia's hips scaled).
 */
function locomotionClips(variant: AvatarVariant, nathan: GltfLike, sophia: GltfLike, mocap: MocapFile | null): LocomotionClips | null {
  const key = `${variant}:${mocap ? 1 : 0}`;
  const hit = clipCache.get(key);
  if (hit) return hit;
  const nPrefix = rigPrefix(boneNames(nathan.scene));
  const sPrefix = rigPrefix(boneNames(sophia.scene));
  const walkSrc = nathan.animations[0];
  const idleSrc = sophia.animations[0];
  if (!nPrefix || !sPrefix || !walkSrc || !idleSrc) return null;
  const nHip = hipHeight(nathan.scene, nPrefix);
  const sHip = hipHeight(sophia.scene, sPrefix);
  const base = variant === "nathan"
    ? {
        walk: inPlaceClip(walkSrc, nPrefix, "walk"),
        idle: retargetClip(idleSrc, { fromPrefix: sPrefix, toPrefix: nPrefix, hipScale: nHip / sHip, name: "idle" }),
      }
    : {
        walk: retargetClip(walkSrc, { fromPrefix: nPrefix, toPrefix: sPrefix, hipScale: sHip / nHip, name: "walk" }),
        idle: inPlaceClip(idleSrc, sPrefix, "idle"),
      };
  const clips: LocomotionClips = { ...base, runSpeed: 2.7, crouchSpeed: 0.56 };
  if (mocap) {
    const prefix = variant === "nathan" ? nPrefix : sPrefix;
    const scale = variant === "nathan" ? 1 : sHip / nHip;
    const get = (name: string) => {
      const data = mocap.clips[name];
      return data ? buildMocapClip(data, mocap.fps, prefix, scale) : undefined;
    };
    clips.run = get("run");
    clips.jump = get("jump");
    clips.crouchIdle = get("crouchIdle");
    clips.crouchWalk = get("crouchWalk");
    clips.runSpeed = (mocap.clips.run?.speed ?? 2.7) * scale;
    clips.crouchSpeed = (mocap.clips.crouchWalk?.speed ?? 0.56) * scale;
    const j = mocap.clips.jump;
    if (j?.takeoff !== undefined && j.land !== undefined) clips.jumpTiming = { takeoff: j.takeoff, land: j.land, duration: j.duration };
    else clips.jump = undefined;
  }
  clipCache.set(key, clips);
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
