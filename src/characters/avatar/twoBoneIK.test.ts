import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { rotateBoneWorld, solveTwoBoneIK } from "./twoBoneIK";

/** A leg hanging down: hip at y 1, knee at 0.55, foot at 0.1, with an arbitrary rotated parent (rig-axis independence). */
function leg() {
  const root = new THREE.Group();
  root.rotation.set(0.3, -1.1, 0.7);
  const hip = new THREE.Bone();
  // Counter-rotate so the chain hangs straight down in world space.
  hip.quaternion.copy(root.quaternion).invert();
  hip.position.set(0, 1, 0);
  const knee = new THREE.Bone();
  knee.position.set(0, -0.45, 0);
  const foot = new THREE.Bone();
  foot.position.set(0, -0.45, 0);
  root.add(hip); hip.add(knee); knee.add(foot);
  root.updateMatrixWorld(true);
  return { root, hip, knee, foot };
}
const world = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());

describe("solveTwoBoneIK", () => {
  it("puts the end effector on a reachable target", () => {
    const { hip, knee, foot } = leg();
    const target = world(hip).add(new THREE.Vector3(0.3, -0.5, 0.35));
    solveTwoBoneIK(hip, knee, foot, target, world(hip).add(new THREE.Vector3(0, 0, 2)));
    expect(world(foot).distanceTo(target)).toBeLessThan(1e-3);
  });

  it("bends the joint toward the pole", () => {
    const { hip, knee, foot } = leg();
    const target = world(hip).add(new THREE.Vector3(0, -0.6, 0.2));
    const polePoint = world(hip).add(new THREE.Vector3(0, 0, 3));
    solveTwoBoneIK(hip, knee, foot, target, polePoint);
    const k = world(knee), h = world(hip);
    // The knee sits on the pole's side (+Z) of the hip → target line.
    const line = target.clone().sub(h).normalize();
    const off = k.clone().sub(h);
    off.addScaledVector(line, -off.dot(line));
    expect(off.z).toBeGreaterThan(0.1);
  });

  it("keeps bone lengths", () => {
    const { hip, knee, foot } = leg();
    solveTwoBoneIK(hip, knee, foot, world(hip).add(new THREE.Vector3(0.2, -0.4, 0.5)), world(hip).add(new THREE.Vector3(0, 1, 1)));
    expect(world(hip).distanceTo(world(knee))).toBeCloseTo(0.45, 4);
    expect(world(knee).distanceTo(world(foot))).toBeCloseTo(0.45, 4);
  });

  it("reaches straight toward an unreachable target", () => {
    const { hip, knee, foot } = leg();
    const target = world(hip).add(new THREE.Vector3(0, 0, 5));
    solveTwoBoneIK(hip, knee, foot, target, world(hip).add(new THREE.Vector3(0, 1, 0)));
    const toFoot = world(foot).sub(world(hip));
    expect(toFoot.length()).toBeGreaterThan(0.89);
    expect(toFoot.normalize().z).toBeGreaterThan(0.99);
  });

  it("weight 0 leaves the animated pose", () => {
    const { hip, knee, foot } = leg();
    const before = world(foot);
    solveTwoBoneIK(hip, knee, foot, new THREE.Vector3(5, 5, 5), new THREE.Vector3(0, 0, 9), 0);
    expect(world(foot).distanceTo(before)).toBeLessThan(1e-9);
  });

  it("weight 0.5 lands between the pose and the target", () => {
    const { hip, knee, foot } = leg();
    const before = world(foot);
    const target = world(hip).add(new THREE.Vector3(0, -0.3, 0.6));
    solveTwoBoneIK(hip, knee, foot, target, world(hip).add(new THREE.Vector3(0, 0, 2)), 0.5);
    const after = world(foot);
    expect(after.distanceTo(before)).toBeGreaterThan(0.05);
    expect(after.distanceTo(target)).toBeGreaterThan(0.05);
  });
});

describe("rotateBoneWorld", () => {
  it("rotates about a world axis regardless of parent rotation", () => {
    const { hip, foot } = leg();
    const h = world(hip);
    rotateBoneWorld(hip, new THREE.Vector3(1, 0, 0), -Math.PI / 2);
    // Down (−Y) rotated −90° about +X points to −Z... three.js right-hand rule: −Y → +Z for −90°.
    const d = world(foot).sub(h).normalize();
    expect(Math.abs(d.z)).toBeGreaterThan(0.99);
  });
});
