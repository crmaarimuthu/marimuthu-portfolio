import * as THREE from "three";

/**
 * Analytic two-bone IK in world space, independent of a rig's local bone
 * axes (the Renderpeople rig is a 3ds Max biped export):
 *  1. the law of cosines gives the joint (knee/elbow) angle for the
 *     target distance, in the plane through the root, the target and a
 *     pole point (where the joint should point);
 *  2. the upper bone is turned so its child lands on that joint position,
 *     then the lower bone so the end effector lands on the target.
 * `weight` blends from the animated pose (0) to the solved pose (1).
 * Bone lengths come from the current pose, so any rig scale works.
 */
const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
const dir = new THREE.Vector3(), toPole = new THREE.Vector3(), perp = new THREE.Vector3(), n = new THREE.Vector3();
const want = new THREE.Vector3(), from = new THREE.Vector3(), to = new THREE.Vector3();
const qDelta = new THREE.Quaternion(), qWorld = new THREE.Quaternion(), qParent = new THREE.Quaternion(), qLocal = new THREE.Quaternion();

/** Turn `bone` in world space by the rotation taking direction `f` to `t`, blended by weight. */
function aimBone(bone: THREE.Object3D, f: THREE.Vector3, t: THREE.Vector3, weight: number): void {
  if (f.lengthSq() < 1e-12 || t.lengthSq() < 1e-12) return;
  qDelta.setFromUnitVectors(f.normalize(), t.normalize());
  bone.getWorldQuaternion(qWorld);
  qWorld.premultiply(qDelta);
  if (bone.parent) bone.parent.getWorldQuaternion(qParent).invert();
  else qParent.identity();
  qLocal.copy(qParent).multiply(qWorld);
  bone.quaternion.slerp(qLocal, weight);
  bone.updateMatrixWorld(true);
}

export function solveTwoBoneIK(
  upper: THREE.Object3D,
  lower: THREE.Object3D,
  end: THREE.Object3D,
  target: THREE.Vector3,
  pole: THREE.Vector3,
  weight = 1,
): void {
  if (weight <= 0) return;
  upper.updateWorldMatrix(true, true);
  upper.getWorldPosition(a);
  lower.getWorldPosition(b);
  end.getWorldPosition(c);
  const l1 = a.distanceTo(b), l2 = b.distanceTo(c);
  if (l1 < 1e-5 || l2 < 1e-5) return;
  dir.subVectors(target, a);
  const d = THREE.MathUtils.clamp(dir.length(), Math.abs(l1 - l2) + 1e-4, l1 + l2 - 1e-4);
  dir.normalize();
  // Bend direction: the pole, made perpendicular to the root→target line.
  toPole.subVectors(pole, a);
  perp.copy(toPole).addScaledVector(dir, -toPole.dot(dir));
  if (perp.lengthSq() < 1e-10) {
    // Pole on the line: keep the current bend plane.
    n.subVectors(b, a).cross(dir);
    perp.crossVectors(dir, n);
    if (perp.lengthSq() < 1e-10) perp.set(0, 1, 0).cross(dir);
  }
  perp.normalize();
  const cosA = THREE.MathUtils.clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
  const sinA = Math.sqrt(1 - cosA * cosA);
  want.copy(a).addScaledVector(dir, cosA * l1).addScaledVector(perp, sinA * l1);
  aimBone(upper, from.subVectors(b, a), to.subVectors(want, a), weight);
  lower.getWorldPosition(b);
  end.getWorldPosition(c);
  aimBone(lower, from.subVectors(c, b), to.subVectors(target, b), weight);
}

/** Rotate a bone about a world-space axis (e.g. lean the spine forward), blended by weight. */
export function rotateBoneWorld(bone: THREE.Object3D, axis: THREE.Vector3, angle: number): void {
  if (Math.abs(angle) < 1e-6) return;
  qDelta.setFromAxisAngle(axis, angle);
  bone.getWorldQuaternion(qWorld);
  qWorld.premultiply(qDelta);
  if (bone.parent) bone.parent.getWorldQuaternion(qParent).invert();
  else qParent.identity();
  bone.quaternion.copy(qParent).multiply(qWorld);
  bone.updateMatrixWorld(true);
}
