"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { surfaceTextures } from "@/engine/materials/materialLibrary";
import { environmentRuntime } from "./environmentRuntime";
import { buildTreeInstances, type TreeInstance, type TreeSpecies } from "./vegetationLayout";

/**
 * Procedural vegetation: three original tree species built from code
 * (no third-party models), drawn with GPU instancing and a 2-level LOD:
 *  - near: bark trunk + branches and alpha-tested leaf cards
 *    (canvas-painted leaf clusters), wind sway in the vertex shader,
 *    casting shadows;
 *  - far: a handful of triangles per tree, no shadows.
 * Trees are re-bucketed between LODs at 4 Hz by camera distance.
 */
const windUniforms = { uWindTime: { value: 0 }, uWindStrength: { value: 0.3 } };

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Canvas leaf-cluster atlas: broadleaf clumps (left half), needles/fronds (right half). */
function makeLeafTexture(): THREE.Texture {
  if (typeof document === "undefined") return new THREE.Texture();
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const g = c.getContext("2d")!;
  const r = seeded(42);
  // Broadleaf clump.
  for (let i = 0; i < 260; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 108;
    const x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d;
    const l = 30 + r() * 26;
    g.fillStyle = `hsl(${92 + r() * 28}, ${38 + r() * 22}%, ${l * 0.55 + 10}%)`;
    g.beginPath();
    g.ellipse(x, y, 7 + r() * 6, 3.5 + r() * 3, r() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
  // Pinnate frond / needle strip: central rib with angled leaflets.
  g.strokeStyle = "#4b5b2a";
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(384, 250);
  g.lineTo(384, 6);
  g.stroke();
  for (let y = 12; y < 248; y += 5) {
    const len = 100 * Math.sin((y / 256) * Math.PI) + 8;
    g.strokeStyle = `hsl(${88 + r() * 24}, ${40 + r() * 20}%, ${22 + r() * 14}%)`;
    g.lineWidth = 2.6;
    for (const side of [-1, 1]) {
      g.beginPath();
      g.moveTo(384, y);
      g.lineTo(384 + side * len, y - len * 0.45);
      g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Quad with UVs into one half of the atlas (0 = clump, 1 = frond). */
function card(w: number, h: number, half: 0 | 1): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 0.5 + half * 0.5);
  return g;
}

function branch(from: THREE.Vector3, to: THREE.Vector3, r0: number, r1: number): THREE.BufferGeometry {
  const len = from.distanceTo(to);
  const g = new THREE.CylinderGeometry(r1, r0, len, 6, 1, true);
  g.translate(0, len / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
  g.applyQuaternion(q);
  g.translate(from.x, from.y, from.z);
  return g;
}

interface SpeciesGeometry { wood: THREE.BufferGeometry; leaves: THREE.BufferGeometry; far: THREE.BufferGeometry }

function placeCard(geo: THREE.BufferGeometry, pos: THREE.Vector3, yaw: number, pitch: number, roll = 0): THREE.BufferGeometry {
  geo.rotateZ(roll);
  geo.rotateX(pitch);
  geo.rotateY(yaw);
  geo.translate(pos.x, pos.y, pos.z);
  return geo;
}

/** Re-point leaf normals away from the crown centre (soft volumetric canopy shading). */
function crownNormals(g: THREE.BufferGeometry, center: THREE.Vector3, squashY = 1): THREE.BufferGeometry {
  const pos = g.attributes.position as THREE.BufferAttribute;
  const nor = g.attributes.normal as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.set(pos.getX(i) - center.x, (pos.getY(i) - center.y) * squashY, pos.getZ(i) - center.z).normalize();
    v.y = v.y * 0.7 + 0.3;
    v.normalize();
    nor.setXYZ(i, v.x, v.y, v.z);
  }
  nor.needsUpdate = true;
  return g;
}

function strip(g: THREE.BufferGeometry): THREE.BufferGeometry {
  // mergeGeometries needs identical attribute sets.
  const out = g.index ? g.toNonIndexed() : g;
  for (const name of Object.keys(out.attributes)) if (!["position", "normal", "uv"].includes(name)) out.deleteAttribute(name);
  return out;
}

function buildBroadleaf(): SpeciesGeometry {
  const r = seeded(7);
  const wood: THREE.BufferGeometry[] = [branch(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.1, 3.4, 0), 0.26, 0.17)];
  const leaves: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + r();
    const start = new THREE.Vector3(0.08, 2.4 + r() * 1.0, 0);
    const end = new THREE.Vector3(Math.cos(a) * (1.6 + r()), 4.4 + r() * 1.6, Math.sin(a) * (1.6 + r()));
    wood.push(branch(start, end, 0.12, 0.05));
  }
  for (let i = 0; i < 42; i++) {
    const a = r() * Math.PI * 2, u = r();
    const rad = 2.5 * Math.sqrt(1 - Math.pow(u * 2 - 1, 2)) + 0.4;
    const p = new THREE.Vector3(Math.cos(a) * rad * r() ** 0.4, 3.6 + u * 3.6, Math.sin(a) * rad * r() ** 0.4);
    leaves.push(placeCard(card(2.2, 2.2, 0), p, a + Math.PI / 2, (r() - 0.5) * 1.4, r() * 3));
  }
  const far = new THREE.IcosahedronGeometry(2.7, 1);
  far.scale(1, 0.95, 1);
  far.translate(0, 5.3, 0);
  const trunk = new THREE.CylinderGeometry(0.15, 0.24, 3.6, 5);
  trunk.translate(0, 1.8, 0);
  return { wood: mergeGeometries(wood.map(strip))!, leaves: crownNormals(mergeGeometries(leaves.map(strip))!, new THREE.Vector3(0, 5.2, 0)), far: mergeGeometries([strip(far), strip(trunk)])! };
}

function buildConifer(): SpeciesGeometry {
  const r = seeded(11);
  const wood = [branch(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 9.5, 0), 0.24, 0.04)];
  const leaves: THREE.BufferGeometry[] = [];
  const tiers = 9;
  for (let t = 0; t < tiers; t++) {
    const y = 1.8 + t * 0.85;
    const rad = 2.4 * (1 - t / tiers) + 0.35;
    const count = Math.max(3, Math.round(7 * (1 - t / tiers)) + 2);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + t * 0.7 + r() * 0.3;
      const p = new THREE.Vector3(Math.cos(a) * rad * 0.5, y, Math.sin(a) * rad * 0.5);
      // Drooping needle sprays pointing outward.
      leaves.push(placeCard(card(rad * 1.1, rad * 1.25, 1), p, -a + Math.PI / 2, -1.15 + r() * 0.2, Math.PI / 2));
    }
  }
  const far = new THREE.ConeGeometry(2.4, 8.2, 7);
  far.translate(0, 5.6, 0);
  const trunk = new THREE.CylinderGeometry(0.12, 0.2, 1.8, 5);
  trunk.translate(0, 0.9, 0);
  return { wood: mergeGeometries(wood.map(strip))!, leaves: crownNormals(mergeGeometries(leaves.map(strip))!, new THREE.Vector3(0, 4.5, 0), 0.6), far: mergeGeometries([strip(far), strip(trunk)])! };
}

function buildPalm(): SpeciesGeometry {
  const r = seeded(19);
  const wood: THREE.BufferGeometry[] = [];
  const segs = 7;
  let prev = new THREE.Vector3(0, 0, 0);
  for (let i = 1; i <= segs; i++) {
    const t = i / segs;
    const next = new THREE.Vector3(Math.sin(t * 1.4) * 1.3, t * 7.5, 0);
    wood.push(branch(prev, next, 0.22 - t * 0.06, 0.2 - t * 0.06));
    prev = next;
  }
  const top = prev;
  const leaves: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + r() * 0.3;
    // Frond: two segments bending down from the crown.
    const f1 = card(1.6, 2.4, 1);
    f1.translate(0, 1.2, 0);
    leaves.push(placeCard(f1, top, a, 0.9 + r() * 0.2, 0));
    const f2 = card(1.4, 2.0, 1);
    f2.translate(0, 1.0, 0);
    const tip = top.clone().add(new THREE.Vector3(Math.sin(a) * 1.9, 0.75, Math.cos(a) * 1.9));
    leaves.push(placeCard(f2, tip, a, 1.75 + r() * 0.2, 0));
  }
  const far = new THREE.IcosahedronGeometry(2.2, 0);
  far.scale(1, 0.35, 1);
  far.translate(top.x, top.y, top.z);
  const trunk = new THREE.CylinderGeometry(0.16, 0.2, 7.5, 5);
  trunk.translate(0.6, 3.75, 0);
  return { wood: mergeGeometries(wood.map(strip))!, leaves: mergeGeometries(leaves.map(strip))!, far: mergeGeometries([strip(far), strip(trunk)])! };
}

function patchWind(mat: THREE.Material, strength: number, foliage = false): void {
  mat.onBeforeCompile = (shader) => {
    if (foliage) {
      // Leaf cards carry crown-shaped (spherical) normals; keep them on
      // back faces too so the canopy shades as a volume, not as planes.
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <normal_fragment_begin>",
        THREE.ShaderChunk.normal_fragment_begin.replace("float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;", "float faceDirection = 1.0;"),
      );
    }
    shader.uniforms.uWindTime = windUniforms.uWindTime;
    shader.uniforms.uWindStrength = windUniforms.uWindStrength;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uWindTime;\nuniform float uWindStrength;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        {
          vec3 root = vec3(0.0);
          #ifdef USE_INSTANCING
            root = instanceMatrix[3].xyz;
          #endif
          float phase = dot(root.xz, vec2(0.13, 0.17));
          float h = max(0.0, transformed.y) * 0.12;
          float sway = sin(uWindTime * 1.3 + phase) * 0.6 + sin(uWindTime * 2.9 + phase * 1.7) * 0.25;
          float flutter = sin(uWindTime * 7.0 + transformed.x * 3.0 + transformed.z * 2.0 + phase) * 0.04;
          transformed.x += (sway * h * h + flutter) * uWindStrength * ${strength.toFixed(2)};
          transformed.z += (sway * 0.5 * h * h + flutter) * uWindStrength * ${strength.toFixed(2)};
        }`);
  };
  mat.customProgramCacheKey = () => "wind-" + strength.toFixed(2) + (foliage ? "-leaf" : "");
}

interface SpeciesMeshes { near: [THREE.InstancedMesh, THREE.InstancedMesh]; far: THREE.InstancedMesh; trees: TreeInstance[] }

export function Vegetation({ density, nearDistance = 110, farDistance = Infinity, shadows = true }: {
  density: number;
  nearDistance?: number;
  /** Trees beyond this are not drawn at all (distance streaming for low tiers). */
  farDistance?: number;
  shadows?: boolean;
}) {
  const camera = useThree((s) => s.camera);
  const built = useMemo(() => {
    const all = buildTreeInstances(density);
    const leafTex = makeLeafTexture();
    const bark = surfaceTextures("bark");
    const barkMat = new THREE.MeshStandardMaterial({ map: bark.color, normalMap: bark.normal, roughness: 0.95, metalness: 0, color: "#b8a898" });
    const leafMat = new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.75, metalness: 0 });
    const farMats: Record<TreeSpecies, THREE.MeshStandardMaterial> = {
      broadleaf: new THREE.MeshStandardMaterial({ color: "#3c5a2a", roughness: 0.95, flatShading: true }),
      conifer: new THREE.MeshStandardMaterial({ color: "#26402a", roughness: 0.95, flatShading: true }),
      palm: new THREE.MeshStandardMaterial({ color: "#4e6a2e", roughness: 0.95, flatShading: true }),
    };
    patchWind(leafMat, 1, true);
    patchWind(barkMat, 0.35);
    const geos: Record<TreeSpecies, SpeciesGeometry> = { broadleaf: buildBroadleaf(), conifer: buildConifer(), palm: buildPalm() };
    const species: Partial<Record<TreeSpecies, SpeciesMeshes>> = {};
    for (const sp of ["broadleaf", "conifer", "palm"] as TreeSpecies[]) {
      const trees = all.filter((t) => t.species === sp);
      if (!trees.length) continue;
      const n = trees.length;
      const wood = new THREE.InstancedMesh(geos[sp].wood, barkMat, n);
      const leaves = new THREE.InstancedMesh(geos[sp].leaves, leafMat, n);
      const far = new THREE.InstancedMesh(geos[sp].far, farMats[sp], n);
      for (const m of [wood, leaves]) { m.castShadow = shadows; m.receiveShadow = true; m.frustumCulled = false; m.count = 0; }
      far.receiveShadow = true;
      far.frustumCulled = false;
      far.count = 0;
      species[sp] = { near: [wood, leaves], far, trees };
    }
    const disposables: Array<{ dispose: () => void }> = [leafTex, barkMat, leafMat, ...Object.values(farMats)];
    for (const g of Object.values(geos)) disposables.push(g.wood, g.leaves, g.far);
    return { species, disposables, total: all.length };
  }, [density, shadows]);

  useEffect(() => () => built.disposables.forEach((d) => d.dispose()), [built]);

  const matrices = useMemo(() => {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const out = new Map<TreeInstance, THREE.Matrix4>();
    for (const sm of Object.values(built.species)) {
      for (const t of sm!.trees) {
        p.set(t.x, t.y - 0.1, t.z);
        q.setFromAxisAngle(up, t.yaw);
        s.setScalar(t.scale);
        out.set(t, m.compose(p, q, s).clone());
      }
    }
    return out;
  }, [built]);

  const timer = useRef(1);
  useFrame((_, dt) => {
    windUniforms.uWindTime.value += Math.min(dt, 0.1);
    windUniforms.uWindStrength.value = 0.25 + environmentRuntime.wind * 1.2;
    timer.current += dt;
    if (timer.current < 0.25) return;
    timer.current = 0;
    const cx = camera.position.x, cz = camera.position.z;
    const near2 = nearDistance * nearDistance;
    const far2 = farDistance * farDistance;
    for (const sm of Object.values(built.species)) {
      const { near, far, trees } = sm!;
      let ni = 0, fi = 0;
      for (const t of trees) {
        const d2 = (t.x - cx) ** 2 + (t.z - cz) ** 2;
        const mat = matrices.get(t)!;
        if (d2 < near2) {
          near[0].setMatrixAt(ni, mat);
          near[1].setMatrixAt(ni, mat);
          ni++;
        } else if (d2 < far2) {
          far.setMatrixAt(fi++, mat);
        }
      }
      near[0].count = near[1].count = ni;
      far.count = fi;
      near[0].instanceMatrix.needsUpdate = near[1].instanceMatrix.needsUpdate = far.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group name="layer:vegetation">
      {Object.values(built.species).map((sm, i) => (
        <group key={i}>
          <primitive object={sm!.near[0]} />
          <primitive object={sm!.near[1]} />
          <primitive object={sm!.far} />
        </group>
      ))}
    </group>
  );
}
