import * as THREE from "three";

/**
 * Both Renderpeople rigs are the same 88-joint skeleton with a per-model
 * name prefix (`rp_nathan_animated_003_walking_hip` vs
 * `rp_sophia_animated_003_idling_hip`). A clip recorded on one can drive
 * the other by renaming its tracks, so each person gets two real motion
 * capture clips (walk from Nathan, idle from Sophia) instead of one.
 *
 * Rotations transfer directly (same joint frames). Only the hip keeps a
 * position track, scaled by the ratio of the two rest hip heights so a
 * shorter person does not float or sink. All other translation tracks
 * (root motion, neck) are dropped: locomotion is driven by the
 * controller, not by the clip.
 */
export function rigPrefix(boneNames: string[]): string | null {
  const root = boneNames.find((n) => n.endsWith("_root"));
  return root ? root.slice(0, -"root".length) : null;
}

export interface RetargetOptions {
  fromPrefix: string;
  toPrefix: string;
  /** target rest hip height / source rest hip height */
  hipScale: number;
  name?: string;
}

export function retargetClip(clip: THREE.AnimationClip, o: RetargetOptions): THREE.AnimationClip {
  const tracks: THREE.KeyframeTrack[] = [];
  for (const track of clip.tracks) {
    const dot = track.name.lastIndexOf(".");
    const node = track.name.slice(0, dot);
    const property = track.name.slice(dot + 1);
    if (!node.startsWith(o.fromPrefix)) continue;
    const joint = node.slice(o.fromPrefix.length);
    const target = o.toPrefix + joint;
    if (property === "quaternion") {
      tracks.push(new THREE.QuaternionKeyframeTrack(`${target}.quaternion`, Array.from(track.times), Array.from(track.values)));
    } else if (property === "position" && joint === "hip") {
      const values = Array.from(track.values, (v) => v * o.hipScale);
      tracks.push(new THREE.VectorKeyframeTrack(`${target}.position`, Array.from(track.times), values));
    }
  }
  return new THREE.AnimationClip(o.name ?? clip.name, clip.duration, tracks);
}

/** Native clip with root/neck translation removed, so the native and retargeted clips match in behaviour. */
export function inPlaceClip(clip: THREE.AnimationClip, prefix: string, name?: string): THREE.AnimationClip {
  return retargetClip(clip, { fromPrefix: prefix, toPrefix: prefix, hipScale: 1, name });
}
