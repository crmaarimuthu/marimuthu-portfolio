import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * Runtime preparation of the realistic concept-car GLBs
 * (`tools/prepare-car-model.mjs`, CC-BY 4.0, see assets/ASSET_LICENSES.md).
 *
 * The source has ~100 meshes; drawn as authored it costs ~100 draw calls
 * per car. `buildCarPrototype` bakes it once per GLB into:
 *   container (model space: forward −Z, like the Kenney models)
 *     ├─ body pivot   → one merged mesh per material (pitch/roll target)
 *     └─ 4 wheel pivots at the hubs, world-aligned (rotation.y = steer,
 *        rotation.x = spin), each with one merged mesh per material
 * so a car is ~25–40 draw calls and the drive loop treats it exactly
 * like a Kenney model. Instances clone the prototype (geometry shared)
 * and get their own paint materials.
 */
export interface CarPrototype {
  container: THREE.Group;
  length: number;
}

const WHEEL_RE = /^Wheel(Front|Rear)(L|R)$/;
const PAINT_RE = /^Paint [12]/;

/** Copies an attribute to plain float32 (meshopt-quantised data is normalised ints). */
function toFloat(attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): THREE.BufferAttribute {
  const out = new Float32Array(attr.count * attr.itemSize);
  for (let i = 0; i < attr.count; i++) {
    for (let c = 0; c < attr.itemSize; c++) out[i * attr.itemSize + c] = attr.getComponent(i, c);
  }
  return new THREE.BufferAttribute(out, attr.itemSize);
}

const KEEP = ["position", "normal", "uv", "uv1", "tangent"] as const;

function bakedGeometry(mesh: THREE.Mesh, toSpace: THREE.Matrix4, keep: readonly string[]): THREE.BufferGeometry {
  const src = mesh.geometry;
  const g = new THREE.BufferGeometry();
  for (const name of keep) {
    const a = src.getAttribute(name);
    if (a) g.setAttribute(name, toFloat(a));
  }
  // mergeGeometries needs every input indexed or none: index everything.
  const count = src.getAttribute("position").count;
  g.setIndex(src.index ? Array.from(src.index.array) : Array.from({ length: count }, (_, i) => i));
  const m = new THREE.Matrix4().multiplyMatrices(toSpace, mesh.matrixWorld);
  g.applyMatrix4(m);
  return g;
}

/** Merge every mesh under `root` (filter applies) into one mesh per material, expressed in `space`'s frame. */
function mergeByMaterial(meshes: THREE.Mesh[], space: THREE.Object3D): THREE.Mesh[] {
  const toSpace = new THREE.Matrix4().copy(space.matrixWorld).invert();
  const buckets = new Map<THREE.Material, THREE.Mesh[]>();
  for (const mesh of meshes) {
    const mat = mesh.material as THREE.Material;
    if (!buckets.has(mat)) buckets.set(mat, []);
    buckets.get(mat)!.push(mesh);
  }
  const out: THREE.Mesh[] = [];
  for (const [mat, list] of buckets) {
    // Attribute sets must match inside a bucket: keep only those every mesh has.
    const keep = KEEP.filter((n) => list.every((m) => m.geometry.getAttribute(n)));
    const geoms = list.map((m) => bakedGeometry(m, toSpace, keep));
    const merged = geoms.length === 1 ? geoms[0] : mergeGeometries(geoms, false);
    if (!merged) continue;
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, mat);
    mesh.name = mat.name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    out.push(mesh);
  }
  return out;
}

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
  if (mat.name === "Glass" || ((mat as THREE.MeshPhysicalMaterial).transmission ?? 0) > 0) return glassMaterial();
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

  // Face model-space −Z: the headlights mark the front.
  const box = new THREE.Box3().setFromObject(source);
  const center = box.getCenter(new THREE.Vector3());
  const lights = source.getObjectByName("BodyHeadlights");
  const front = lights ? new THREE.Box3().setFromObject(lights).getCenter(new THREE.Vector3()) : null;
  if (front && front.z > center.z) inner.rotation.y = Math.PI;
  container.updateMatrixWorld(true);

  const wheelNodes: THREE.Object3D[] = [];
  source.traverse((o) => {
    if (WHEEL_RE.test(o.name)) wheelNodes.push(o);
  });
  const inWheel = new Set<THREE.Object3D>();
  for (const w of wheelNodes) w.traverse((o) => inWheel.add(o));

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
  owned: THREE.Material[];
}

/** Clone a prototype (shared geometry) with its own body paint. */
export function instantiateCar(proto: CarPrototype, paint: string): CarInstance {
  const root = proto.container.clone(true);
  const owned: THREE.Material[] = [];
  const base = new THREE.Color(paint);
  const accent = base.clone().multiplyScalar(0.45);
  const swapped = new Map<THREE.Material, THREE.Material>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mat = mesh.material as THREE.MeshPhysicalMaterial;
    if (!PAINT_RE.test(mat.name)) return;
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
  return { root, frontWheels, rearWheels, body, owned };
}
