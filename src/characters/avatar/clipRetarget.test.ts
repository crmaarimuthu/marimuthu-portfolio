import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { inPlaceClip, retargetClip, rigPrefix } from "./clipRetarget";

const A = "rp_nathan_animated_003_walking_";
const B = "rp_sophia_animated_003_idling_";

function clip(prefix: string): THREE.AnimationClip {
  return new THREE.AnimationClip("Take 001", 1, [
    new THREE.VectorKeyframeTrack(`${prefix}root.position`, [0, 1], [0, 0, 0, 0, 0, 1.4]),
    new THREE.VectorKeyframeTrack(`${prefix}hip.position`, [0, 1], [0, 0.95, 0, 0, 0.97, 0]),
    new THREE.QuaternionKeyframeTrack(`${prefix}hip.quaternion`, [0, 1], [0, 0, 0, 1, 0, 0.1, 0, 0.995]),
    new THREE.VectorKeyframeTrack(`${prefix}neck.position`, [0, 1], [0, 0.1, 0, 0, 0.1, 0]),
    new THREE.QuaternionKeyframeTrack(`${prefix}upperleg_l.quaternion`, [0, 1], [0, 0, 0, 1, 0.2, 0, 0, 0.98]),
    new THREE.QuaternionKeyframeTrack(`unrelated_bone.quaternion`, [0], [0, 0, 0, 1]),
  ]);
}

describe("clip retargeting between Renderpeople rigs", () => {
  it("finds the rig prefix from the root bone", () => {
    expect(rigPrefix([`${A}hip`, `${A}root`, `${A}spine_01`])).toBe(A);
    expect(rigPrefix(["Hips", "Spine"])).toBeNull();
  });

  it("renames rotation tracks onto the target rig", () => {
    const out = retargetClip(clip(A), { fromPrefix: A, toPrefix: B, hipScale: 0.9 });
    const names = out.tracks.map((t) => t.name).sort();
    expect(names).toEqual([`${B}hip.position`, `${B}hip.quaternion`, `${B}upperleg_l.quaternion`].sort());
    const q = out.tracks.find((t) => t.name === `${B}upperleg_l.quaternion`)!;
    expect(Array.from(q.values)).toEqual([0, 0, 0, 1, 0.2, 0, 0, 0.98].map((v) => Math.fround(v)));
  });

  it("scales the hip height and drops root motion", () => {
    const out = retargetClip(clip(A), { fromPrefix: A, toPrefix: B, hipScale: 0.9 });
    const hip = out.tracks.find((t) => t.name === `${B}hip.position`)!;
    expect(hip.values[1]).toBeCloseTo(0.95 * 0.9, 5);
    expect(out.tracks.some((t) => t.name.endsWith("root.position"))).toBe(false);
    expect(out.tracks.some((t) => t.name.endsWith("neck.position"))).toBe(false);
    expect(out.duration).toBe(1);
  });

  it("in-place clip keeps the rig and removes translation except the hip", () => {
    const out = inPlaceClip(clip(A), A, "walk");
    expect(out.name).toBe("walk");
    expect(out.tracks.every((t) => t.name.startsWith(A))).toBe(true);
    expect(out.tracks.filter((t) => t.name.endsWith(".position")).map((t) => t.name)).toEqual([`${A}hip.position`]);
  });
});
