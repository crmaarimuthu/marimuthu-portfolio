import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * Bakes loaded glTF meshes into one mesh per material (draw-call
 * reduction). Meshopt-quantised attributes are copied to float32 first,
 * because merging and matrix application need plain floats.
 */
export function toFloatAttribute(attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): THREE.BufferAttribute {
  const out = new Float32Array(attr.count * attr.itemSize);
  for (let i = 0; i < attr.count; i++) {
    for (let c = 0; c < attr.itemSize; c++) out[i * attr.itemSize + c] = attr.getComponent(i, c);
  }
  return new THREE.BufferAttribute(out, attr.itemSize);
}

/** `color`: vehicle far meshes bake their base colour into vertex colour. */
const KEEP = ["position", "normal", "uv", "uv1", "tangent", "color"] as const;

function bakedGeometry(mesh: THREE.Mesh, toSpace: THREE.Matrix4, keep: readonly string[]): THREE.BufferGeometry {
  const src = mesh.geometry;
  const g = new THREE.BufferGeometry();
  for (const name of keep) {
    const a = src.getAttribute(name);
    if (a) g.setAttribute(name, toFloatAttribute(a));
  }
  // mergeGeometries needs every input indexed or none: index everything.
  const count = src.getAttribute("position").count;
  g.setIndex(src.index ? Array.from(src.index.array) : Array.from({ length: count }, (_, i) => i));
  g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(toSpace, mesh.matrixWorld));
  return g;
}

/** Merge `meshes` into one mesh per material, expressed in `space`'s frame. */
export function mergeByMaterial(meshes: THREE.Mesh[], space: THREE.Object3D): THREE.Mesh[] {
  space.updateMatrixWorld(true);
  const toSpace = new THREE.Matrix4().copy(space.matrixWorld).invert();
  const buckets = new Map<THREE.Material, THREE.Mesh[]>();
  for (const mesh of meshes) {
    const mat = mesh.material as THREE.Material;
    if (!buckets.has(mat)) buckets.set(mat, []);
    buckets.get(mat)!.push(mesh);
  }
  const out: THREE.Mesh[] = [];
  for (const [mat, list] of buckets) {
    const keep = KEEP.filter((n) => list.every((m) => m.geometry.getAttribute(n)));
    const geoms = list.map((m) => bakedGeometry(m, toSpace, keep));
    const merged = geoms.length === 1 ? geoms[0] : mergeGeometries(geoms, false);
    if (!merged) continue;
    merged.computeBoundingSphere();
    merged.computeBoundingBox();
    const mesh = new THREE.Mesh(merged, mat);
    mesh.name = mat.name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    out.push(mesh);
  }
  return out;
}

export interface MergedModel {
  /** One entry per material, in the model's root frame, sitting on y = 0. */
  parts: Array<{ geometry: THREE.BufferGeometry; material: THREE.Material }>;
  size: THREE.Vector3;
}

const cache = new WeakMap<THREE.Object3D, MergedModel>();

/** Whole glTF scene → per-material parts, base at y = 0 and centred in x/z. Cached per scene. */
export function mergeScene(scene: THREE.Object3D): MergedModel {
  const hit = cache.get(scene);
  if (hit) return hit;
  const root = scene.clone(true);
  root.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && !(o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.Mesh);
  });
  const merged = mergeByMaterial(meshes, root);
  const box = new THREE.Box3();
  for (const m of merged) box.union(m.geometry.boundingBox!);
  const shift = new THREE.Vector3(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
  for (const m of merged) {
    m.geometry.translate(shift.x, shift.y, shift.z);
    m.geometry.computeBoundingSphere();
  }
  const result = { parts: merged.map((m) => ({ geometry: m.geometry, material: m.material as THREE.Material })), size: box.getSize(new THREE.Vector3()) };
  cache.set(scene, result);
  return result;
}
