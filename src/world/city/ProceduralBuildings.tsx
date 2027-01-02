"use client";

import { useSettingsStore } from "@/state/useSettingsStore";
import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { BUILDING_ARCHETYPES, FLOOR_HEIGHT, GROUND_FLOOR_HEIGHT, type BuildingArchetype, type FacadeStyle } from "./buildingArchetypes";
import { patchSurfaceMaterial, surfaceTextures, type SurfaceSlot } from "@/engine/materials/materialLibrary";
import { environmentRuntime } from "@/world/environment/environmentRuntime";

/**
 * Procedural, instanced city buildings.
 *
 * One InstancedMesh (= one draw call) per facade style. Walls use the PBR
 * texture library with world-space box UVs; a facade shader layered on
 * MeshStandardMaterial (so sun, shadows, IBL and fog all still apply)
 * adds, per face and in building-local metres:
 *  - a window grid sized to the face (bays × floors), with frames,
 *  - glazing: low roughness dielectric → reflects the sky IBL; behind it
 *    a randomized "interior" tint and blinds per window,
 *  - ground-floor storefronts and an illuminated sign band,
 *  - a cornice/parapet trim at the top,
 *  - night: a deterministic random subset of windows lit (HDR emissive,
 *    feeds bloom), more lit in the evening than late at night.
 */
const facadeUniforms = { uNight: { value: 0 }, uLitFraction: { value: 0 }, uBevel: { value: 1 } };

const STYLE_CONFIG: Record<FacadeStyle, { slot: SurfaceSlot; tile: number; tint: string; bay: number; winX: [number, number]; winY: [number, number] }> = {
  glass: { slot: "concrete", tile: 3, tint: "#c8ccd0", bay: 1.5, winX: [0.06, 0.94], winY: [0.08, 0.94] },
  concrete: { slot: "concrete", tile: 2.5, tint: "#d9d4cc", bay: 2.6, winX: [0.16, 0.84], winY: [0.2, 0.86] },
  brick: { slot: "brick", tile: 2.2, tint: "#ffffff", bay: 2.8, winX: [0.24, 0.76], winY: [0.22, 0.82] },
  plaster: { slot: "plaster", tile: 2.5, tint: "#efe6d6", bay: 2.9, winX: [0.26, 0.74], winY: [0.24, 0.8] },
};

function applyFacadePatch(mat: THREE.MeshStandardMaterial, style: FacadeStyle): void {
  const c = STYLE_CONFIG[style];
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = facadeUniforms.uNight;
    shader.uniforms.uLitFraction = facadeUniforms.uLitFraction;
    shader.uniforms.uBevel = facadeUniforms.uBevel;
    // Style parameters are uniforms: all four facade styles share one program.
    shader.uniforms.uBay = { value: c.bay };
    shader.uniforms.uWin = { value: new THREE.Vector4(c.winX[0], c.winX[1], c.winY[0], c.winY[1]) };
    shader.uniforms.uCurtainWall = { value: style === "glass" ? 1 : 0 };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>
        attribute vec4 aFacade; // x: seed, y: storefront, z: has flat roof, w: unused
        varying vec2 vFacadeUv;
        varying vec2 vFacadeSize;
        varying float vFacadeRoof;
        varying vec4 vFacadeData;
        varying vec3 vFacadeTangent;`)
      .replace("#include <worldpos_vertex>", `#include <worldpos_vertex>
        vec3 fs = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        vec3 fl = position * fs;
        vec3 fn = objectNormal;
        vFacadeRoof = step(0.5, fn.y);
        if (abs(fn.x) > 0.5) { vFacadeUv = vec2(fl.z * sign(fn.x) + fs.z * 0.5, fl.y + fs.y * 0.5); vFacadeSize = vec2(fs.z, fs.y); }
        else { vFacadeUv = vec2(-fl.x * sign(fn.z) + fs.x * 0.5, fl.y + fs.y * 0.5); vFacadeSize = vec2(fs.x, fs.y); }
        vFacadeData = aFacade;
        // World direction of increasing facade u (for the edge bevel).
        vec3 localT = abs(fn.x) > 0.5 ? vec3(0.0, 0.0, sign(fn.x)) : vec3(-sign(fn.z), 0.0, 0.0);
        vFacadeTangent = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * localT);`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        uniform float uNight;
        uniform float uLitFraction;
        uniform float uBevel;
        uniform float uBay;
        uniform vec4 uWin;
        uniform float uCurtainWall;
        varying vec2 vFacadeUv;
        varying vec2 vFacadeSize;
        varying float vFacadeRoof;
        varying vec4 vFacadeData;
        varying vec3 vFacadeTangent;
        float fHash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 45.164))) * 43758.5453); }
        float facadeGlass = 0.0;
        float facadeFrame = 0.0;
        float facadeLit = 0.0;
        float facadeSign = 0.0;
        float facadeWarm = 0.0;
        vec3 facadeSignColor = vec3(0.0);`)
      .replace("#include <map_fragment>", `#include <map_fragment>
        if (vFacadeRoof < 0.5) {
          float seed = vFacadeData.x;
          bool store = vFacadeData.y > 0.5;
          float groundH = store ? ${GROUND_FLOOR_HEIGHT.toFixed(2)} : ${FLOOR_HEIGHT.toFixed(2)};
          float margin = 0.55;
          float usable = max(1.0, vFacadeSize.x - margin * 2.0);
          float bays = max(1.0, floor(usable / uBay));
          float bw = usable / bays;
          float lx = vFacadeUv.x - margin;
          float bayIdx = floor(lx / bw);
          float bx = fract(lx / bw);
          float y = vFacadeUv.y;
          float top = vFacadeSize.y - 0.9;
          bool inBays = lx > 0.0 && lx < usable;
          // Cornice / parapet trim.
          if (y > top) diffuseColor.rgb *= 0.78;
          if (y > top - 0.12 && y < top) diffuseColor.rgb *= 0.6;
          if (store && y < groundH) {
            // Storefront glazing with a mullion every bay, and a sign band.
            bool glassZone = inBays && bx > 0.06 && bx < 0.94 && y > 0.3 && y < groundH - 0.95;
            if (glassZone) { facadeGlass = 1.0; facadeFrame = step(bx, 0.085) + step(0.915, bx); }
            float signPick = fHash(vec3(floor(seed * 53.0), bayIdx, 9.0));
            if (y > groundH - 0.8 && y < groundH - 0.35 && inBays && bx > 0.12 && bx < 0.88 && signPick > 0.35) {
              facadeSign = 1.0;
              float h = fHash(vec3(floor(seed * 97.0), bayIdx, 3.0));
              facadeSignColor = h < 0.33 ? vec3(0.1, 0.75, 1.0) : h < 0.66 ? vec3(1.0, 0.55, 0.15) : vec3(0.95, 0.95, 0.85);
              diffuseColor.rgb = mix(vec3(0.08), facadeSignColor * 0.6, 0.6);
            }
          } else if (inBays && y < top) {
            float floorIdx = floor((y - groundH) / ${FLOOR_HEIGHT.toFixed(2)});
            float fy = fract((y - groundH) / ${FLOOR_HEIGHT.toFixed(2)});
            bool win = bx > uWin.x && bx < uWin.y && fy > uWin.z && fy < uWin.w && y > groundH;
            if (win) {
              facadeGlass = 1.0;
              float ex = min(bx - uWin.x, uWin.y - bx) * bw;
              float ey = min(fy - uWin.z, uWin.w - fy) * ${FLOOR_HEIGHT.toFixed(2)};
              facadeFrame = step(min(ex, ey), 0.06);
              float r = fHash(vec3(bayIdx, floorIdx, floor(seed * 1000.0)));
              facadeLit = step(r, uLitFraction) * (0.45 + 0.75 * fHash(vec3(floorIdx, bayIdx * 1.7, seed * 5.0)));
              facadeWarm = fHash(vec3(bayIdx * 3.1, floorIdx, seed * 31.0));
            } else if (uCurtainWall > 0.5) {
              // Curtain wall spandrels: dark glass panels between floors.
              facadeGlass = 0.6;
            }
          }
          if (facadeGlass > 0.0) {
            float r = fHash(vec3(floor(vFacadeUv.x / max(bw, 0.5)), floor(vFacadeUv.y / ${FLOOR_HEIGHT.toFixed(2)}), seed * 17.0));
            vec3 interior = mix(vec3(0.03, 0.035, 0.04), vec3(0.09, 0.08, 0.07), r);
            interior = mix(interior, vec3(0.05, 0.09, 0.12), 0.6 * uCurtainWall);
            diffuseColor.rgb = mix(interior, vec3(0.1, 0.105, 0.11), facadeFrame);
          }
        } else {
          diffuseColor.rgb *= 0.55; // roof membrane / gravel reads darker
        }`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        if (facadeGlass > 0.0) roughnessFactor = mix(0.04, 0.45, facadeFrame);`)
      .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>
        if (facadeGlass > 0.0) metalnessFactor = facadeFrame * 0.8;`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        if (facadeGlass > 0.0 && facadeFrame < 0.5) {
          vec3 lamp = mix(vec3(1.0, 0.74, 0.45), vec3(0.85, 0.92, 1.0), step(0.7, facadeWarm));
          totalEmissiveRadiance += lamp * facadeLit * uNight * 1.2;
        }
        totalEmissiveRadiance += facadeSignColor * facadeSign * (0.15 + 1.35 * uNight);`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        // Bevelled edges (shader bevel, no extra geometry): within 12 cm of
        // a vertical corner or the parapet the normal turns up to 45° toward
        // the neighbouring face, so corners catch light like a chamfer.
        if (vFacadeRoof < 0.5 && uBevel > 0.5) {
          const float BEVEL = 0.12;
          float eL = vFacadeUv.x, eR = vFacadeSize.x - vFacadeUv.x, eT = vFacadeSize.y - vFacadeUv.y;
          vec3 tView = normalize((viewMatrix * vec4(vFacadeTangent, 0.0)).xyz);
          vec3 upView = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
          float wL = 1.0 - smoothstep(0.0, BEVEL, eL);
          float wR = 1.0 - smoothstep(0.0, BEVEL, eR);
          float wT = 1.0 - smoothstep(0.0, BEVEL, eT);
          normal = normalize(normal - tView * wL + tView * wR + upView * wT);
          // Slight wear: exposed edges read a touch lighter.
          diffuseColor.rgb *= 1.0 + 0.16 * max(max(wL, wR), wT) * (1.0 - facadeGlass);
        }`);
  };
}

function buildMaterial(style: FacadeStyle): THREE.MeshStandardMaterial {
  const c = STYLE_CONFIG[style];
  const t = surfaceTextures(c.slot);
  const mat = new THREE.MeshStandardMaterial({
    map: t.color, normalMap: t.normal, roughnessMap: t.arm, metalnessMap: t.arm, aoMap: t.arm,
    color: c.tint, roughness: 1, metalness: 1, envMapIntensity: 1.15,
  });
  applyFacadePatch(mat, style);
  patchSurfaceMaterial(mat, { tileMeters: c.tile, wettable: true, puddles: 0, macroVariation: 0.18 });
  const surfaceKey = mat.customProgramCacheKey;
  mat.customProgramCacheKey = () => "facade-" + surfaceKey();
  return mat;
}

function makeInstances(list: BuildingArchetype[], material: THREE.Material, geometry: THREE.BufferGeometry): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, list.length));
  mesh.count = list.length;
  const data = new Float32Array(Math.max(1, list.length) * 4);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
  list.forEach((b, i) => {
    p.set(b.x, b.height / 2, b.z);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), b.rotationY);
    s.set(b.width, b.height, b.depth);
    m.compose(p, q, s);
    mesh.setMatrixAt(i, m);
    data.set([b.seed, b.storefront ? 1 : 0, b.roof === "flat" ? 1 : 0, 0], i * 4);
  });
  geometry.setAttribute("aFacade", new THREE.InstancedBufferAttribute(data, 4));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}

export function ProceduralBuildings() {
  const { meshes, disposables } = useMemo(() => {
    const styles: FacadeStyle[] = ["glass", "concrete", "brick", "plaster"];
    const out: THREE.Object3D[] = [];
    const dispose: Array<{ dispose: () => void }> = [];
    for (const style of styles) {
      const list = BUILDING_ARCHETYPES.filter((b) => b.style === style);
      if (!list.length) continue;
      const geo = new THREE.BoxGeometry(1, 1, 1);
      const mat = buildMaterial(style);
      out.push(makeInstances(list, mat, geo));
      dispose.push(geo, mat);
    }
    // Pitched roofs for the suburban houses (triangular prism, clay tiles).
    const gables = BUILDING_ARCHETYPES.filter((b) => b.roof === "gable");
    if (gables.length) {
      const shape = new THREE.Shape([new THREE.Vector2(-0.5, 0), new THREE.Vector2(0.5, 0), new THREE.Vector2(0, 1)]);
      const roofGeo = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false });
      roofGeo.translate(0, 0, -0.5);
      const t = surfaceTextures("roof");
      const roofMat = new THREE.MeshStandardMaterial({ map: t.color, normalMap: t.normal, roughnessMap: t.arm, aoMap: t.arm, roughness: 1, metalness: 0, color: "#d8c4b8" });
      patchSurfaceMaterial(roofMat, { tileMeters: 2, wettable: true, puddles: 0 });
      const roofs = new THREE.InstancedMesh(roofGeo, roofMat, gables.length);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
      gables.forEach((b, i) => {
        p.set(b.x, b.height, b.z);
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), b.rotationY);
        s.set(b.width * 1.08, 2.6, b.depth * 1.06);
        m.compose(p, q, s);
        roofs.setMatrixAt(i, m);
      });
      roofs.castShadow = true;
      roofs.receiveShadow = true;
      roofs.computeBoundingSphere();
      out.push(roofs);
      dispose.push(roofGeo, roofMat);
    }
    // Rooftop plant (HVAC units, water tanks) on flat roofs.
    const flat = BUILDING_ARCHETYPES.filter((b) => b.roof === "flat");
    const unitGeo = new THREE.BoxGeometry(1, 1, 1);
    const unitMat = new THREE.MeshStandardMaterial({ color: "#8d9296", roughness: 0.55, metalness: 0.6 });
    const units = new THREE.InstancedMesh(unitGeo, unitMat, flat.length * 2);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
    let n = 0;
    for (const b of flat) {
      for (let k = 0; k < 2; k++) {
        const ox = (k === 0 ? -0.22 : 0.18) * b.width + (b.seed - 0.5);
        const oz = (k === 0 ? 0.15 : -0.2) * b.depth;
        const c = Math.cos(b.rotationY), sn = Math.sin(b.rotationY);
        p.set(b.x + ox * c + oz * sn, b.height + 0.6, b.z - ox * sn + oz * c);
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), b.rotationY);
        s.set(1.6 + b.seed, 1.2, 1.4);
        m.compose(p, q, s);
        units.setMatrixAt(n++, m);
      }
    }
    units.count = n;
    units.castShadow = true;
    units.computeBoundingSphere();
    out.push(units);
    dispose.push(unitGeo, unitMat);
    return { meshes: out, disposables: dispose };
  }, []);

  useEffect(() => () => disposables.forEach((d) => d.dispose()), [disposables]);

  useFrame(() => {
    const night = environmentRuntime.nightFactor;
    facadeUniforms.uNight.value = night;
    // More windows lit in the evening than in the small hours.
    const h = environmentRuntime.hours;
    const evening = h >= 17 || h < 1 ? 0.55 : h >= 1 && h < 5 ? 0.18 : 0.35;
    facadeUniforms.uLitFraction.value = evening;
    facadeUniforms.uBevel.value = useSettingsStore.getState().graphics.edgeBevel ? 1 : 0;
  });

  return (
    <group name="layer:buildings">
      {meshes.map((o, i) => <primitive key={i} object={o} />)}
    </group>
  );
}
