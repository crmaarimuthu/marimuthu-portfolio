import * as THREE from "three";
import { mergeByMaterial } from "@/engine/assets/mergeModel";

/**
 * Runtime preparation of the realistic vehicle GLBs: the Khronos concept
 * car (`tools/prepare-car-model.mjs`) and the vinish.dev models
 * (`tools/prepare-vehicle-models.mjs`), both CC-BY 4.0, see
 * assets/ASSET_LICENSES.md.
 *
 * The sources have ~100–180 meshes; drawn as authored that is one draw
 * call each. `buildCarPrototype` bakes a GLB once into:
 *   container (model space: forward −Z)
 *     ├─ body pivot   → one merged mesh per material (pitch/roll target)
 *     └─ 4 wheel pivots at the hubs, world-aligned (rotation.y = steer,
 *        rotation.x = spin), each with one merged mesh per material
 * so a car is ~25–40 draw calls and the drive loop treats it exactly
 * the same way for every model. Instances clone the prototype (geometry shared)
 * and get their own paint materials.
 *
 * Two body parts stay separate so the enter/exit lifecycle can move them:
 *   body pivot ─ "door-driver": the driver's front door, pivoted on its
 *                front (hinge) edge; userData.openSign is the swing direction
 *              ─ "steering": the steering wheel, pivoted at its centre
 *                (close meshes only: the far meshes have no interior)
 */
export interface CarPrototype {
  container: THREE.Group;
  length: number;
}

/** `C` is a motorcycle's single centred wheel. */
const WHEEL_RE = /^Wheel(Front|Rear)(L|R|C)$/;
/** Concept car: "Paint 1/2"; vinish.dev: "Paint_<Colour>". */
const PAINT_RE = /^Paint[ _]/;
const GLASS_RE = /^Glass(_Clear)?$/;
/** Driver's door: vinish.dev front-left / cab door, or the concept car's left door assembly. */
const DOOR_RE = /^(Door_FL|Door_L|BodyDoorL.*)$/;
const STEERING_RE = /^(Steering_Wheel|InteriorSteering(Wheel0[1-4]|Emblem|HandleL|HandleR))$/;
/** Wheel rim tilt from vertical: the rim's top leans toward the dashboard. */
export const STEERING_TILT = 0.4;

/** Shared glass: reflective tint without the extra transmission render pass. */
let glass: THREE.MeshPhysicalMaterial | null = null;
function glassMaterial(): THREE.MeshPhysicalMaterial {
  glass ??= new THREE.MeshPhysicalMaterial({
    name: "Glass",
    color: "#0d1418",
    metalness: 0,
    roughness: 0.04,
    transparent: true,
    opacity: 0.42,
    clearcoat: 1,
    clearcoatRoughness: 0.02,
    envMapIntensity: 1.6,
    depthWrite: false,
  });
  return glass;
}

function adaptMaterial(mat: THREE.Material): THREE.Material {
  if (GLASS_RE.test(mat.name) || ((mat as THREE.MeshPhysicalMaterial).transmission ?? 0) > 0) return glassMaterial();
  const std = mat as THREE.MeshStandardMaterial;
  if (std.isMeshStandardMaterial) std.envMapIntensity = PAINT_RE.test(mat.name) ? 1.25 : 1;
  return mat;
}

const cache = new WeakMap<THREE.Object3D, CarPrototype>();

export function buildCarPrototype(scene: THREE.Object3D): CarPrototype {
  const hit = cache.get(scene);
  if (hit) return hit;

  const source = scene.clone(true);
  const container = new THREE.Group();
  const bodyPivot = new THREE.Group();
  bodyPivot.name = "body";
  const inner = new THREE.Group();
  inner.add(source);
  bodyPivot.add(inner);
  container.add(bodyPivot);
  container.updateMatrixWorld(true);

  // Face model-space −Z: the front wheels (or the concept car's
  // headlights) mark the front.
  const box = new THREE.Box3().setFromObject(source);
  const center = box.getCenter(new THREE.Vector3());
  const marker = source.getObjectByName("WheelFrontL") ?? source.getObjectByName("WheelFrontC") ?? source.getObjectByName("BodyHeadlights");
  const front = marker ? new THREE.Box3().setFromObject(marker).getCenter(new THREE.Vector3()) : null;
  if (front && front.z > center.z) inner.rotation.y = Math.PI;
  container.updateMatrixWorld(true);

  const wheelNodes: THREE.Object3D[] = [];
  source.traverse((o) => {
    if (WHEEL_RE.test(o.name)) wheelNodes.push(o);
  });
  const inWheel = new Set<THREE.Object3D>();
  for (const w of wheelNodes) w.traverse((o) => inWheel.add(o));

  // Separate parts (door, steering wheel): collected before the body merge.
  const partPivots: THREE.Group[] = [];
  const separate = (re: RegExp, name: string, pivotAt: (box: THREE.Box3) => THREE.Vector3, setup?: (pivot: THREE.Group, box: THREE.Box3) => void) => {
    const roots: THREE.Object3D[] = [];
    source.traverse((o) => { if (re.test(o.name) && !inWheel.has(o)) roots.push(o); });
    const meshes: THREE.Mesh[] = [];
    for (const r of roots) r.traverse((o) => { if ((o as THREE.Mesh).isMesh && !inWheel.has(o)) meshes.push(o as THREE.Mesh); });
    if (!meshes.length) return;
    const box = new THREE.Box3();
    for (const m of meshes) box.expandByObject(m);
    const pivot = new THREE.Group();
    pivot.name = name;
    pivot.position.copy(pivotAt(box));
    setup?.(pivot, box);
    for (const m of meshes) { inWheel.add(m); m.material = adaptMaterial(m.material as THREE.Material); }
    partPivots.push(pivot);
    bodyPivot.add(pivot);
    pivot.updateMatrixWorld(true);
    for (const m of mergeByMaterial(meshes, pivot)) pivot.add(m);
    bodyPivot.remove(pivot);
  };
  // Model space faces −Z: the hinge is the door's front (min z), outer edge.
  separate(DOOR_RE, "door-driver", (box) => {
    const c = box.getCenter(new THREE.Vector3());
    return new THREE.Vector3(c.x < 0 ? box.min.x : box.max.x, c.y, box.min.z);
  }, (pivot, box) => {
    // Opening swings the rear edge (+Z of the hinge) outward, toward sign(x).
    pivot.userData.openSign = Math.sign(box.getCenter(new THREE.Vector3()).x) || -1;
  });
  separate(STEERING_RE, "steering", (box) => box.getCenter(new THREE.Vector3()), (pivot) => {
    // Rotation axis: the column, pointing at the driver (+Z here) and up.
    pivot.userData.axis = new THREE.Vector3(0, Math.sin(STEERING_TILT), Math.cos(STEERING_TILT));
  });

  const bodyMeshes: THREE.Mesh[] = [];
  source.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && !inWheel.has(o)) {
      const m = o as THREE.Mesh;
      m.material = adaptMaterial(m.material as THREE.Material);
      bodyMeshes.push(m);
    }
  });
  const bodyMerged = mergeByMaterial(bodyMeshes, bodyPivot);

  const wheelPivots: THREE.Group[] = [];
  for (const w of wheelNodes) {
    const hub = new THREE.Box3().setFromObject(w).getCenter(new THREE.Vector3());
    const pivot = new THREE.Group();
    pivot.name = w.name.toLowerCase().includes("front") ? "wheel-front" : "wheel-rear";
    pivot.position.copy(hub);
    container.add(pivot);
    pivot.updateMatrixWorld(true);
    const meshes: THREE.Mesh[] = [];
    w.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        const m = o as THREE.Mesh;
        m.material = adaptMaterial(m.material as THREE.Material);
        meshes.push(m);
      }
    });
    for (const m of mergeByMaterial(meshes, pivot)) pivot.add(m);
    wheelPivots.push(pivot);
  }

  bodyPivot.remove(inner);
  for (const m of bodyMerged) bodyPivot.add(m);
  for (const p of partPivots) bodyPivot.add(p);

  // Sit on the ground.
  container.updateMatrixWorld(true);
  const finalBox = new THREE.Box3().setFromObject(container);
  container.position.y = -finalBox.min.y;
  const size = finalBox.getSize(new THREE.Vector3());

  const proto = { container, length: Math.max(size.x, size.z) };
  cache.set(scene, proto);
  return proto;
}

export interface CarInstance {
  root: THREE.Group;
  frontWheels: THREE.Object3D[];
  rearWheels: THREE.Object3D[];
  body: THREE.Object3D | null;
  /** Driver's door pivot (rotation.y = openSign × angle), or null. */
  door: THREE.Object3D | null;
  /** Steering wheel pivot (rotate about userData.axis), or null on far meshes. */
  steering: THREE.Object3D | null;
  owned: THREE.Material[];
}

/** Clone a prototype (shared geometry); `paint` repaints the body, omitted keeps the authored livery. */
export function instantiateCar(proto: CarPrototype, paint?: string): CarInstance {
  const root = proto.container.clone(true);
  const owned: THREE.Material[] = [];
  const base = new THREE.Color(paint ?? "#ffffff");
  const accent = base.clone().multiplyScalar(0.45);
  const swapped = new Map<THREE.Material, THREE.Material>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mat = mesh.material as THREE.MeshPhysicalMaterial;
    if (paint === undefined || !PAINT_RE.test(mat.name)) return;
    let next = swapped.get(mat);
    if (!next) {
      const c = mat.clone();
      c.color.copy(mat.name.startsWith("Paint 2") ? accent : base);
      owned.push(c);
      swapped.set(mat, c);
      next = c;
    }
    mesh.material = next;
  });
  const frontWheels: THREE.Object3D[] = [];
  const rearWheels: THREE.Object3D[] = [];
  let body: THREE.Object3D | null = null;
  for (const c of root.children) {
    if (c.name === "wheel-front") frontWheels.push(c);
    else if (c.name === "wheel-rear") rearWheels.push(c);
    else if (c.name === "body") body = c;
  }
  const door = body?.getObjectByName("door-driver") ?? null;
  const steering = body?.getObjectByName("steering") ?? null;
  return { root, frontWheels, rearWheels, body, door, steering, owned };
}
