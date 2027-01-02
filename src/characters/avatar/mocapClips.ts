import * as THREE from "three";

/**
 * Motion-capture clips from the CMU Graphics Lab Motion Capture Database
 * (mocap.cs.cmu.edu, "free for use in research and commercial projects"),
 * retargeted offline onto the Renderpeople rig by tools/retarget-mocap.mjs:
 *  - run:        16_35 "run/jog", one 0.8 s cycle, in place;
 *  - jump:       16_01 "jump", a standing jump with take-off and landing marks;
 *  - crouchWalk: 77_29 "creeping walk", one cycle, in place;
 *  - crouchIdle: 77_34 "creep and pause", a 2 s crouched hold.
 * Tracks are keyed by joint suffix (the part after the rig's name prefix),
 * so the same file drives both rigs.
 */
export interface MocapClipData {
  name: string;
  duration: number;
  frames: number;
  /** Loops: measured travel speed of the capture (m/s), for stride matching. */
  speed?: number;
  /** Jump: clip times (s) of take-off and landing. */
  takeoff?: number;
  land?: number;
  /** Joint suffix → flat quaternion keys (x, y, z, w per frame). */
  q: Record<string, number[]>;
  /** Hips position keys (x, y, z per frame), in the Nathan rig's units. */
  hip: number[];
}

export interface MocapFile {
  fps: number;
  clips: Record<string, MocapClipData>;
}

export const MOCAP_URL = "/models/people/mocap/cmu-locomotion.json";

let pending: Promise<MocapFile | null> | null = null;

/** Fetched once per page; resolves to null if the file is missing (procedural fallback). */
export function loadMocap(): Promise<MocapFile | null> {
  pending ??= fetch(MOCAP_URL)
    .then((r) => (r.ok ? (r.json() as Promise<MocapFile>) : null))
    .catch(() => null);
  return pending;
}

/** Test hook. */
export function resetMocapCache(): void {
  pending = null;
}

/**
 * Build a three.js clip for a rig with bone-name `prefix`. `hipScale`
 * scales the hips track for a rig whose rest hip height differs from the
 * retarget target's (target height / Nathan height).
 */
export function buildMocapClip(data: MocapClipData, fps: number, prefix: string, hipScale = 1): THREE.AnimationClip {
  const times = Array.from({ length: data.frames }, (_, i) => i / fps);
  const tracks: THREE.KeyframeTrack[] = [];
  for (const [joint, values] of Object.entries(data.q)) {
    if (values.length !== data.frames * 4) continue;
    tracks.push(new THREE.QuaternionKeyframeTrack(`${prefix}${joint}.quaternion`, times, values));
  }
  if (data.hip.length === data.frames * 3) {
    tracks.push(new THREE.VectorKeyframeTrack(`${prefix}hip.position`, times, data.hip.map((v) => v * hipScale)));
  }
  return new THREE.AnimationClip(data.name, data.duration, tracks);
}
