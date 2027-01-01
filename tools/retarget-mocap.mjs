#!/usr/bin/env node
/**
 * Retargets CMU motion-capture clips (BVH, Bruce Hahne's 2010
 * MotionBuilder-friendly conversion, frame 0 = added T-pose) onto the
 * Renderpeople rig used by the city's people (docs/architecture/ASSET_PIPELINE.md).
 *
 *   node tools/retarget-mocap.mjs <bvh-dir> <target.glb> <out.json>
 *
 * CMU licence (mocap.cs.cmu.edu): "This data is free for use in research
 * and commercial projects worldwide." Citation: "The data used in this
 * project was obtained from mocap.cs.cmu.edu. The database was created
 * with funding from NSF EIA-0196217."
 *
 * Method (world-space delta retargeting with a rest-pose alignment):
 *  - Both skeletons are turned to face the same way (the target's rest
 *    facing). For each mapped joint, A = the rotation that carries the
 *    target's rest bone direction onto the source's T-pose bone direction
 *    (hips: a full frame from the up and left-right axes).
 *  - Per frame: target world rotation = D(f) · A · R_target_rest, where
 *    D(f) = R_source(f) · R_source(T-pose)⁻¹ is the source joint's
 *    world-space rotation since the T-pose. Local rotations follow from the
 *    parent chain; unmapped joints (fingers, twist, face) keep their rest.
 *  - Hips translation is scaled by the ratio of hip heights. Loops remove
 *    the root's travel (locomotion is driven by the controller) and are
 *    closed by a short cross-fade; the measured travel speed is stored so
 *    the game can stride-match playback rate.
 *  - Clip heading is normalised: loops face their direction of travel,
 *    in-place clips their average facing.
 *
 * Output: compact JSON of per-joint quaternion tracks keyed by joint
 * suffix (the part after the rig's name prefix), so one file drives both
 * Renderpeople rigs (src/characters/avatar/mocapClips.ts).
 */
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import * as THREE from "three";
import { BVHLoader } from "three/examples/jsm/loaders/BVHLoader.js";
import fs from "node:fs";
import path from "node:path";

const [, , bvhDir, targetGlb, outJson] = process.argv;
if (!bvhDir || !targetGlb || !outJson) {
  console.error("usage: retarget-mocap.mjs <bvh-dir> <target.glb> <out.json>");
  process.exit(2);
}

/** Clip definitions. Windows are in seconds of the source (after the T-pose frame). */
const CLIPS = [
  { name: "run", file: "16_35.bvh", kind: "loop", cycle: [0.55, 0.9], search: [0.25, 1.35] },
  { name: "jump", file: "16_01.bvh", kind: "jump" },
  { name: "crouchWalk", file: "77_29.bvh", kind: "loop", cycle: [0.9, 1.6], search: [2, 14] },
  { name: "crouchIdle", file: "77_34.bvh", kind: "idle", window: 2.0, search: [1, 9] },
];

const FPS = 60;

/** Target joint suffix → CMU (MotionBuilder-named) joint, and the child used for its direction. */
const MAP = {
  hip: ["Hips"],
  spine_01: ["LowerBack", "Spine"],
  spine_02: ["Spine", "Spine1"],
  spine_03: ["Spine1", "Neck"],
  neck: ["Neck", "Head"],
  head: ["Head"],
  shoulder_l: ["LeftShoulder", "LeftArm"],
  upperarm_l: ["LeftArm", "LeftForeArm"],
  lowerarm_l: ["LeftForeArm", "LeftHand"],
  hand_l: ["LeftHand", "LeftFingerBase"],
  shoulder_r: ["RightShoulder", "RightArm"],
  upperarm_r: ["RightArm", "RightForeArm"],
  lowerarm_r: ["RightForeArm", "RightHand"],
  hand_r: ["RightHand", "RightFingerBase"],
  upperleg_l: ["LeftUpLeg", "LeftLeg"],
  lowerleg_l: ["LeftLeg", "LeftFoot"],
  foot_l: ["LeftFoot", "LeftToeBase"],
  ball_l: ["LeftToeBase"],
  upperleg_r: ["RightUpLeg", "RightLeg"],
  lowerleg_r: ["RightLeg", "RightFoot"],
  foot_r: ["RightFoot", "RightToeBase"],
  ball_r: ["RightToeBase"],
};
/** Target direction child for each mapped joint. */
const TARGET_CHILD = {
  spine_01: "spine_02", spine_02: "spine_03", spine_03: "neck", neck: "head",
  shoulder_l: "upperarm_l", upperarm_l: "lowerarm_l", lowerarm_l: "hand_l", hand_l: "middle_01_l",
  shoulder_r: "upperarm_r", upperarm_r: "lowerarm_r", lowerarm_r: "hand_r", hand_r: "middle_01_r",
  upperleg_l: "lowerleg_l", lowerleg_l: "foot_l", foot_l: "ball_l",
  upperleg_r: "lowerleg_r", lowerleg_r: "foot_r", foot_r: "ball_r",
};
/** Joints without a usable child direction reuse their parent's alignment. */
const INHERIT = { head: "neck", ball_l: "foot_l", ball_r: "foot_r" };

const UP = new THREE.Vector3(0, 1, 0);

// ---------- target skeleton ----------
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
const doc = await io.read(targetGlb);
const joints = doc.getRoot().listSkins()[0].listJoints();
const rootJoint = joints.find((j) => j.getName().endsWith("_root"));
const prefix = rootJoint.getName().slice(0, -"root".length);

const tBones = new Map(); // suffix → Object3D
function buildTarget(node, parent) {
  const o = new THREE.Object3D();
  o.name = node.getName().startsWith(prefix) ? node.getName().slice(prefix.length) : node.getName();
  o.position.fromArray(node.getTranslation());
  o.quaternion.fromArray(node.getRotation());
  o.scale.fromArray(node.getScale());
  parent.add(o);
  tBones.set(o.name, o);
  for (const c of node.listChildren()) buildTarget(c, o);
  return o;
}
const tScene = new THREE.Object3D();
buildTarget(rootJoint, tScene);
tScene.updateMatrixWorld(true);
const tOrder = [];
tBones.get("root").traverse((o) => tOrder.push(o));
const tRestLocal = new Map(tOrder.map((o) => [o, o.quaternion.clone()]));
const tRestWorld = new Map(tOrder.map((o) => [o.name, o.getWorldQuaternion(new THREE.Quaternion())]));
const tPos = (n) => tBones.get(n).getWorldPosition(new THREE.Vector3());

function frameBasis(up, side) {
  const u = up.clone().normalize();
  const s = side.clone().sub(u.clone().multiplyScalar(side.dot(u))).normalize();
  const f = new THREE.Vector3().crossVectors(s, u).normalize();
  return new THREE.Matrix4().makeBasis(s, u, f);
}
const tUp = tPos("spine_01").sub(tPos("hip"));
const tSide = tPos("upperleg_l").sub(tPos("upperleg_r"));
const tBasis = frameBasis(tUp, tSide);
const tForward = new THREE.Vector3().setFromMatrixColumn(tBasis, 2).setY(0).normalize();
const tHipHeight = tPos("hip").y - Math.min(tPos("ball_l").y, tPos("ball_r").y);

// ---------- source ----------
function loadSource(file) {
  const text = fs.readFileSync(path.join(bvhDir, file), "utf8");
  const { skeleton, clip } = new BVHLoader().parse(text);
  const root = skeleton.bones[0];
  const holder = new THREE.Object3D();
  holder.add(root);
  const byName = new Map(skeleton.bones.filter((b) => b.name !== "ENDSITE").map((b) => [b.name, b]));
  const mixer = new THREE.AnimationMixer(root);
  mixer.clipAction(clip).play();
  const sample = (t) => {
    mixer.setTime(t);
    holder.updateMatrixWorld(true);
  };
  return { byName, sample, duration: clip.duration, holder };
}

function sourcePose(src, t) {
  src.sample(t);
  const q = new Map();
  const p = new Map();
  for (const [name, b] of src.byName) {
    q.set(name, b.getWorldQuaternion(new THREE.Quaternion()));
    p.set(name, b.getWorldPosition(new THREE.Vector3()));
  }
  return { q, p };
}

function yawBetween(from, to) {
  const a = Math.atan2(from.x, from.z);
  const b = Math.atan2(to.x, to.z);
  return new THREE.Quaternion().setFromAxisAngle(UP, b - a);
}

function facingOf(pose) {
  const side = pose.p.get("LeftUpLeg").clone().sub(pose.p.get("RightUpLeg"));
  const f = new THREE.Vector3().crossVectors(side, UP).normalize();
  return f.setY(0).normalize();
}

function retarget(def) {
  const src = loadSource(def.file);
  const tpose = sourcePose(src, 0);
  // Face the target's rest direction.
  const y0 = yawBetween(facingOf(tpose), tForward);
  const rot = (pose, yaw) => {
    const q = new Map();
    const p = new Map();
    for (const [k, v] of pose.q) q.set(k, yaw.clone().multiply(v));
    for (const [k, v] of pose.p) p.set(k, v.clone().applyQuaternion(yaw));
    return { q, p };
  };
  const ref = rot(tpose, y0);
  const srcHipHeight = ref.p.get("Hips").y - Math.min(ref.p.get("LeftToeBase").y, ref.p.get("RightToeBase").y);
  const scale = tHipHeight / srcHipHeight;

  // Alignment per mapped joint.
  const align = new Map();
  {
    const sB = frameBasis(ref.p.get("Spine").clone().sub(ref.p.get("Hips")), ref.p.get("LeftUpLeg").clone().sub(ref.p.get("RightUpLeg")));
    const m = sB.clone().multiply(tBasis.clone().invert());
    align.set("hip", new THREE.Quaternion().setFromRotationMatrix(m));
  }
  for (const [joint, [sName, sChild]] of Object.entries(MAP)) {
    if (joint === "hip" || !sChild) continue;
    const ds = ref.p.get(sChild).clone().sub(ref.p.get(sName)).normalize();
    const dt = tPos(TARGET_CHILD[joint]).sub(tPos(joint)).normalize();
    align.set(joint, new THREE.Quaternion().setFromUnitVectors(dt, ds));
  }
  for (const [joint, from] of Object.entries(INHERIT)) align.set(joint, align.get(from).clone());
  const refInv = new Map([...ref.q].map(([k, v]) => [k, v.clone().invert()]));

  // Time window.
  const dt = 1 / FPS;
  let t0;
  let t1;
  let yawFix = new THREE.Quaternion();
  let meta = {};
  const poseAt = (t) => rot(sourcePose(src, t), y0);

  if (def.kind === "loop") {
    [t0, t1] = findLoop(poseAt, def.search, def.cycle);
    const a = poseAt(t0).p.get("Hips");
    const b = poseAt(t1).p.get("Hips");
    const travel = b.clone().sub(a).setY(0);
    yawFix = yawBetween(travel.clone().normalize(), tForward);
    meta.speed = +((travel.length() * scale) / (t1 - t0)).toFixed(3);
  } else if (def.kind === "idle") {
    [t0, t1] = findStill(poseAt, def.search, def.window);
    yawFix = yawBetween(facingOf(poseAt((t0 + t1) / 2)), tForward);
  } else if (def.kind === "jump") {
    const j = findJump(poseAt, src.duration);
    t0 = Math.max(dt, j.takeoff - 0.35);
    t1 = Math.min(src.duration, j.land + 0.55);
    yawFix = yawBetween(facingOf(poseAt(j.takeoff)), tForward);
    meta = { takeoff: +(j.takeoff - t0).toFixed(3), land: +(j.land - t0).toFixed(3) };
  }

  const frames = Math.max(2, Math.round((t1 - t0) * FPS) + 1);
  const tracks = Object.fromEntries(Object.keys(MAP).map((j) => [j, []]));
  const hipPos = [];
  const startHip = poseAt(t0).p.get("Hips");
  const endHip = poseAt(t1).p.get("Hips");
  const world = new Map();
  for (let i = 0; i < frames; i++) {
    const t = t0 + ((t1 - t0) * i) / (frames - 1);
    const pose = poseAt(t);
    // Desired world rotations of mapped joints.
    const desired = new Map();
    for (const [joint, [sName]] of Object.entries(MAP)) {
      const d = yawFix.clone().multiply(pose.q.get(sName)).multiply(refInv.get(sName));
      desired.set(joint, d.multiply(align.get(joint)).multiply(tRestWorld.get(joint)));
    }
    // Walk the target chain top-down.
    world.clear();
    for (const o of tOrder) {
      const parentWorld = o.parent && world.has(o.parent) ? world.get(o.parent) : new THREE.Quaternion();
      let local;
      if (desired.has(o.name)) local = parentWorld.clone().invert().multiply(desired.get(o.name));
      else local = tRestLocal.get(o).clone();
      world.set(o, parentWorld.clone().multiply(local));
      if (tracks[o.name]) tracks[o.name].push(local.normalize());
    }
    // Hips translation (root frame == world here: every ancestor is identity).
    const hp = pose.p.get("Hips").clone();
    const disp = hp.clone().sub(ref.p.get("Hips"));
    if (def.kind === "loop") {
      // Remove travel: subtract the straight line from the start to the end hip.
      const k = i / (frames - 1);
      const line = startHip.clone().lerp(endHip, k);
      disp.x = hp.x - line.x;
      disp.z = hp.z - line.z;
    } else {
      disp.x = hp.x - startHip.x;
      disp.z = hp.z - startHip.z;
    }
    if (def.kind === "jump") {
      // Feet stay on the capsule: hips relative to the lowest toe.
      const toe = Math.min(pose.p.get("LeftToeBase").y, pose.p.get("RightToeBase").y);
      const refToe = Math.min(ref.p.get("LeftToeBase").y, ref.p.get("RightToeBase").y);
      disp.y = hp.y - toe - (ref.p.get("Hips").y - refToe);
    }
    disp.applyQuaternion(yawFix).multiplyScalar(scale);
    const rest = tBones.get("hip").position;
    hipPos.push(new THREE.Vector3(rest.x + disp.x, rest.y + disp.y, rest.z + disp.z));
  }

  if (def.kind !== "jump") crossfadeLoop(tracks, hipPos, Math.max(3, Math.round(frames * 0.18)));
  if (def.kind !== "jump") for (const q of Object.values(tracks)) q[q.length - 1] = q[0].clone();
  if (def.kind !== "jump") hipPos[hipPos.length - 1] = hipPos[0].clone();

  const round = (v) => Math.round(v * 10000) / 10000;
  return {
    name: def.name,
    source: def.file,
    duration: +((frames - 1) / FPS).toFixed(4),
    ...meta,
    frames,
    q: Object.fromEntries(Object.entries(tracks).map(([j, qs]) => [j, qs.flatMap((q) => [q.x, q.y, q.z, q.w].map(round))])),
    hip: hipPos.flatMap((p) => [p.x, p.y, p.z].map(round)),
  };
}

/** Pose distance between two source poses (world rotations of the legs and spine). */
function poseDistance(a, b) {
  let s = 0;
  for (const n of ["LeftUpLeg", "LeftLeg", "RightUpLeg", "RightLeg", "LeftArm", "RightArm", "Spine1", "LeftFoot", "RightFoot"]) {
    const qa = a.q.get(n);
    const qb = b.q.get(n);
    s += 1 - Math.abs(qa.dot(qb));
  }
  return s + Math.abs(a.p.get("Hips").y - b.p.get("Hips").y) * 0.02;
}

/** Best loop: window with a length in `cycle` whose end pose matches its start (heading-independent). */
function findLoop(poseAt, [s0, s1], [c0, c1]) {
  const step = 1 / 60;
  let best = [s0, s0 + c0];
  let bestD = Infinity;
  const cache = new Map();
  const get = (t) => {
    const k = Math.round(t / step);
    if (!cache.has(k)) cache.set(k, headingFree(poseAt(k * step)));
    return cache.get(k);
  };
  for (let a = s0; a + c0 <= s1; a += step * 2) {
    for (let len = c0; len <= c1 && a + len <= s1; len += step) {
      const d = poseDistance(get(a), get(a + len));
      if (d < bestD) { bestD = d; best = [a, a + len]; }
    }
  }
  console.log(`  loop ${best[0].toFixed(3)}–${best[1].toFixed(3)} s, mismatch ${bestD.toFixed(4)}`);
  return best;
}

/** Remove the hips' heading so loops compare pose, not direction. */
function headingFree(pose) {
  const f = facingOf(pose);
  const yaw = yawBetween(f, new THREE.Vector3(0, 0, 1));
  const q = new Map();
  for (const [k, v] of pose.q) q.set(k, yaw.clone().multiply(v));
  return { q, p: pose.p };
}

/** Stillest low-hip window of length `len` (crouched hold). */
function findStill(poseAt, [s0, s1], len) {
  let best = [s0, s0 + len];
  let bestScore = Infinity;
  for (let a = s0; a + len <= s1; a += 0.1) {
    let motion = 0;
    let height = 0;
    let prev = null;
    for (let t = a; t <= a + len; t += 0.1) {
      const p = poseAt(t).p.get("Hips");
      height += p.y;
      if (prev) motion += p.distanceTo(prev);
      prev = p;
    }
    const score = motion + height * 0.02;
    if (score < bestScore) { bestScore = score; best = [a, a + len]; }
  }
  console.log(`  still ${best[0].toFixed(2)}–${best[1].toFixed(2)} s`);
  return best;
}

/** First clear flight phase: both toes above their standing height. */
function findJump(poseAt, duration) {
  const ref = poseAt(0.2);
  const floor = Math.min(ref.p.get("LeftToeBase").y, ref.p.get("RightToeBase").y);
  let takeoff = null;
  for (let t = 0.2; t < duration; t += 1 / 120) {
    const p = poseAt(t).p;
    const low = Math.min(p.get("LeftToeBase").y, p.get("RightToeBase").y);
    const air = low > floor + 1.2; // BVH units (~inches/2.5)
    if (air && takeoff === null) takeoff = t;
    if (!air && takeoff !== null && t - takeoff > 0.15) {
      console.log(`  jump takeoff ${takeoff.toFixed(3)} s, land ${t.toFixed(3)} s`);
      return { takeoff, land: t };
    }
  }
  throw new Error("no flight phase found");
}

function crossfadeLoop(tracks, hip, n) {
  const frames = hip.length;
  for (let k = 0; k < n; k++) {
    const i = frames - n + k;
    const w = (k + 1) / (n + 1);
    const s = w * w * (3 - 2 * w);
    for (const qs of Object.values(tracks)) qs[i] = qs[i].clone().slerp(qs[0], s);
    hip[i] = hip[i].clone().lerp(hip[0], s);
  }
}

const out = {
  generator: "tools/retarget-mocap.mjs",
  source: "CMU Graphics Lab Motion Capture Database (mocap.cs.cmu.edu), BVH conversion by B. Hahne (cgspeed.com), via github.com/meshula/cmu-mocap",
  licence: "Free for use in research and commercial projects (mocap.cs.cmu.edu). Created with funding from NSF EIA-0196217.",
  target: path.basename(path.dirname(targetGlb)),
  fps: FPS,
  clips: {},
};
for (const def of CLIPS) {
  console.log(def.name, def.file);
  out.clips[def.name] = retarget(def);
}
fs.writeFileSync(outJson, JSON.stringify(out));
console.log(`wrote ${outJson} (${(fs.statSync(outJson).size / 1024).toFixed(0)} KB)`);
