"use client";

import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { BEACH_SLOPE, BEACH_START_Z, SHELF_Z, WATER_LEVEL } from "@/world/terrain/terrain";
import { environmentRuntime } from "./environmentRuntime";

/**
 * Ocean surface north of the beach.
 *
 * What it is: a MeshStandardMaterial (so sun specular, the PMREM sky
 * reflection, Fresnel from the PBR BRDF, fog and tone mapping all come
 * from the standard pipeline) with
 *  - vertex: a sum of 4 Gerstner waves (analytic normals), amplitude
 *    attenuated by water depth so waves shoal and die at the shoreline,
 *  - fragment: scrolling procedural detail normals, depth-based colour
 *    (turquoise shallows → deep blue), shoreline + crest foam, and
 *    alpha in the shallows so the sand shows through.
 * What it is not: FFT/Tessendorf spectrum ocean, refraction, planar
 * reflections or a fluid simulation (documented in RENDERING_PIPELINE.md).
 */
const oceanUniforms = {
  uTime: { value: 0 },
  uWaveScale: { value: 1 },
  uWind: { value: 0.3 },
};

/** Grid dense near the shoreline (z = BEACH_START_Z) and the centre. */
function buildOceanGeometry(halfX: number, length: number, sx: number, sz: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const z0 = BEACH_START_Z - 4;
  for (let j = 0; j <= sz; j++) {
    const v = j / sz;
    const z = z0 + length * v * v;
    for (let i = 0; i <= sx; i++) {
      const u = (i / sx) * 2 - 1;
      pos.push(Math.sign(u) * halfX * u * u, 0, z);
    }
  }
  for (let j = 0; j < sz; j++) {
    for (let i = 0; i < sx; i++) {
      const a = j * (sx + 1) + i, b = a + 1, c = a + sx + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(new Array(pos.length).fill(0).map((_, k) => (k % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

const GLSL_COMMON = `
  uniform float uTime;
  uniform float uWaveScale;
  uniform float uWind;
  float oceanSeabed(float z) {
    if (z <= ${BEACH_START_Z.toFixed(2)}) return 0.0;
    if (z <= ${SHELF_Z.toFixed(2)}) return -(z - ${BEACH_START_Z.toFixed(2)}) * ${BEACH_SLOPE.toFixed(4)};
    return -${((SHELF_Z - BEACH_START_Z) * BEACH_SLOPE).toFixed(4)} - (z - ${SHELF_Z.toFixed(2)}) * 0.16;
  }
  float oceanDepth(float z) { return max(0.0, ${WATER_LEVEL.toFixed(3)} - oceanSeabed(z)); }
`;

function buildOceanMaterial(withWaves: boolean): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: "#0d3b4f", roughness: 0.06, metalness: 0, transparent: true, envMapIntensity: 1.2,
  });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, oceanUniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>
        ${GLSL_COMMON}
        varying vec3 vOceanPos;
        varying float vOceanCrest;
        vec3 gerstner(vec2 dir, float wavelength, float steep, float speedMul, vec3 p, inout vec3 tangent, inout vec3 binormal, float amp) {
          float k = 6.28318 / wavelength;
          float c = sqrt(9.8 / k) * speedMul;
          vec2 d = normalize(dir);
          float f = k * (dot(d, p.xz) - c * uTime);
          float a = steep / k * amp;
          tangent += vec3(-d.x * d.x * steep * amp * sin(f), d.x * steep * amp * cos(f), -d.x * d.y * steep * amp * sin(f));
          binormal += vec3(-d.x * d.y * steep * amp * sin(f), d.y * steep * amp * cos(f), -d.y * d.y * steep * amp * sin(f));
          return vec3(d.x * a * cos(f), a * sin(f), d.y * a * cos(f));
        }`)
      .replace("#include <beginnormal_vertex>", `
        vec3 oceanP = position;
        vec3 oT = vec3(1.0, 0.0, 0.0);
        vec3 oB = vec3(0.0, 0.0, 1.0);
        vec3 oOff = vec3(0.0);
        float depthAmp = smoothstep(0.0, 2.5, oceanDepth(position.z)) * uWaveScale;
        ${withWaves ? `
          oOff += gerstner(vec2(0.2, -1.0), 22.0, 0.16, 1.0, oceanP, oT, oB, depthAmp);
          oOff += gerstner(vec2(-0.35, -1.0), 13.0, 0.14, 1.0, oceanP, oT, oB, depthAmp);
          oOff += gerstner(vec2(0.7, -0.6), 7.0, 0.12, 1.0, oceanP, oT, oB, depthAmp);
          oOff += gerstner(vec2(-0.8, -0.4), 3.6, 0.08, 1.0, oceanP, oT, oB, depthAmp);
        ` : ""}
        vec3 objectNormal = normalize(cross(oB, oT));
        vOceanCrest = oOff.y;
        #ifdef USE_TANGENT
          vec3 objectTangent = vec3(tangent.xyz);
        #endif`)
      .replace("#include <begin_vertex>", `
        vec3 transformed = position + oOff;
        vOceanPos = position;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        ${GLSL_COMMON}
        varying vec3 vOceanPos;
        varying float vOceanCrest;
        float oHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float oNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(oHash(i), oHash(i + vec2(1, 0)), u.x), mix(oHash(i + vec2(0, 1)), oHash(i + vec2(1, 1)), u.x), u.y);
        }
        float oFbm(vec2 p) { return oNoise(p) * 0.5 + oNoise(p * 2.1 + 3.7) * 0.3 + oNoise(p * 4.3 - 1.3) * 0.2; }
        float oceanFoam = 0.0;`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        float depth = oceanDepth(vOceanPos.z);
        vec3 shallow = vec3(0.16, 0.55, 0.52);
        vec3 deep = vec3(0.012, 0.075, 0.11);
        diffuseColor.rgb = mix(shallow, deep, smoothstep(0.2, 7.0, depth));
        // Shore break: bands of foam that run up the beach with the swell.
        float n = oFbm(vOceanPos.xz * 0.35 + vec2(uTime * 0.05, uTime * 0.11));
        float band = sin(vOceanPos.z * 0.9 + uTime * 1.3 + n * 4.0) * 0.5 + 0.5;
        float shore = (1.0 - smoothstep(0.0, 0.9, depth)) * smoothstep(0.35, 0.8, band * 0.6 + n * 0.7);
        float crest = smoothstep(0.55, 0.95, vOceanCrest / max(0.2, 0.9 * uWaveScale)) * smoothstep(0.45, 0.75, n);
        oceanFoam = clamp(shore + crest * (0.4 + uWind), 0.0, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.95, 0.96), oceanFoam);
        diffuseColor.a = mix(smoothstep(0.0, 1.6, depth) * 0.75 + 0.25, 1.0, oceanFoam);`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor + uWind * 0.05, 0.7, oceanFoam);`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        {
          // Capillary detail: two scrolling noise height fields → view-space normal tilt.
          vec2 p1 = vOceanPos.xz * 0.6 + vec2(uTime * 0.25, uTime * 0.18);
          vec2 p2 = vOceanPos.xz * 1.7 - vec2(uTime * 0.31, -uTime * 0.12);
          float e = 0.08;
          float h0 = oFbm(p1) + 0.5 * oFbm(p2);
          float hx = oFbm(p1 + vec2(e, 0.0)) + 0.5 * oFbm(p2 + vec2(e, 0.0));
          float hz = oFbm(p1 + vec2(0.0, e)) + 0.5 * oFbm(p2 + vec2(0.0, e));
          float strength = (0.18 + 0.25 * uWind) * (1.0 - oceanFoam);
          vec3 wn = normalize(vec3(-(hx - h0) / e * strength, 1.0, -(hz - h0) / e * strength));
          vec3 viewTilt = (viewMatrix * vec4(wn - vec3(0.0, 1.0, 0.0), 0.0)).xyz;
          normal = normalize(normal + viewTilt);
        }`);
  };
  mat.customProgramCacheKey = () => "ocean-" + (withWaves ? "w" : "f");
  return mat;
}

export function Ocean({ quality }: { quality: "flat" | "waves" | "full" }) {
  const withWaves = quality !== "flat";
  const geometry = useMemo(
    () => (withWaves ? buildOceanGeometry(1800, 1700, quality === "full" ? 240 : 140, quality === "full" ? 160 : 90) : buildOceanGeometry(1800, 1700, 8, 8)),
    [withWaves, quality],
  );
  const material = useMemo(() => buildOceanMaterial(withWaves), [withWaves]);
  useEffect(() => () => { geometry.dispose(); material.dispose(); }, [geometry, material]);
  useFrame((_, dt) => {
    oceanUniforms.uTime.value += Math.min(dt, 0.1);
    const wind = environmentRuntime.wind;
    oceanUniforms.uWind.value = wind;
    oceanUniforms.uWaveScale.value = 0.55 + wind * 1.1;
  });
  return <mesh name="layer:ocean" geometry={geometry} material={material} position={[0, WATER_LEVEL, 0]} renderOrder={1} />;
}
