"use client";
/* eslint-disable react-hooks/immutability -- R3F render resources (renderer, meshes, uniforms) are imperative three.js objects mutated in useFrame, outside React rendering; the documented react-three-fiber pattern (as in PostFX.tsx). */

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { BEACH_SLOPE, BEACH_START_Z, SHELF_Z, WATER_LEVEL } from "@/world/terrain/terrain";
import { environmentRuntime } from "./environmentRuntime";
import { useSettingsStore } from "@/state/useSettingsStore";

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
 *  - optional planar reflection (HIGH+): the scene mirrored about the
 *    water plane is rendered into a reduced-size HDR target and blended
 *    in by Schlick Fresnel, distorted by the wave normals.
 * What it is not: FFT/Tessendorf spectrum ocean, refraction or a fluid
 * simulation (documented in RENDERING_PIPELINE.md).
 */
const oceanUniforms = {
  uTime: { value: 0 },
  uWaveScale: { value: 1 },
  uWind: { value: 0.3 },
  uReflection: { value: null as THREE.Texture | null },
  uReflMatrix: { value: new THREE.Matrix4() },
  uReflStrength: { value: 0 },
  uFlow: { value: 1 },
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

function buildOceanMaterial(withWaves: boolean, planar: boolean): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: "#0d3b4f", roughness: 0.06, metalness: 0, transparent: true, envMapIntensity: 1.2,
  });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, oceanUniforms);
    if (planar) {
      shader.vertexShader = "#define OCEAN_PLANAR\n" + shader.vertexShader;
      shader.fragmentShader = "#define OCEAN_PLANAR\n" + shader.fragmentShader;
    }
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>
        ${GLSL_COMMON}
        varying vec3 vOceanPos;
        varying float vOceanCrest;
        #ifdef OCEAN_PLANAR
          uniform mat4 uReflMatrix;
          varying vec4 vReflCoord;
        #endif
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
        vOceanPos = position;
        #ifdef OCEAN_PLANAR
          vReflCoord = uReflMatrix * modelMatrix * vec4(transformed, 1.0);
        #endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        ${GLSL_COMMON}
        varying vec3 vOceanPos;
        varying float vOceanCrest;
        #ifdef OCEAN_PLANAR
          uniform sampler2D uReflection;
          uniform float uReflStrength;
          varying vec4 vReflCoord;
        #endif
        float oHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float oNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(oHash(i), oHash(i + vec2(1, 0)), u.x), mix(oHash(i + vec2(0, 1)), oHash(i + vec2(1, 1)), u.x), u.y);
        }
        uniform float uFlow;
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
        // Lace: real surf foam is a broken, bubbly web, not a smooth sheet.
        // A finer drifting fbm cuts holes into the bands (dense foam keeps a
        // solid core), so the shore no longer reads as fog lying on the water.
        float lace = oFbm(vOceanPos.xz * 2.4 + vec2(uTime * 0.21, -uTime * 0.17) + n * 1.5);
        shore *= smoothstep(0.38, 0.6, lace + shore * 0.3);
        crest *= smoothstep(0.42, 0.62, lace);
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
          // Flow map (two-phase advection) in the surf zone: a procedural
          // flow field of backwash toward the sea plus a longshore current
          // whose strength varies along the beach, advecting the detail.
          float flowMask = uFlow * (1.0 - smoothstep(0.4, 3.5, oceanDepth(vOceanPos.z)));
          if (flowMask > 0.01) {
            vec2 flowDir = vec2(0.55 * (oNoise(vOceanPos.xz * 0.03) * 2.0 - 1.0) + 0.25, 0.7 + 0.3 * oNoise(vOceanPos.xz * 0.05 + 7.0));
            float ph0 = fract(uTime * 0.18);
            float ph1 = fract(uTime * 0.18 + 0.5);
            float wFlow = abs(ph0 * 2.0 - 1.0);
            vec2 q0 = vOceanPos.xz * 0.9 - flowDir * ph0 * 2.2;
            vec2 q1 = vOceanPos.xz * 0.9 - flowDir * ph1 * 2.2 + 0.37;
            float f0 = mix(oFbm(q0), oFbm(q1), wFlow);
            float fx = mix(oFbm(q0 + vec2(e, 0.0)), oFbm(q1 + vec2(e, 0.0)), wFlow);
            float fz = mix(oFbm(q0 + vec2(0.0, e)), oFbm(q1 + vec2(0.0, e)), wFlow);
            h0 = mix(h0, f0 * 1.5, flowMask);
            hx = mix(hx, fx * 1.5, flowMask);
            hz = mix(hz, fz * 1.5, flowMask);
          }
          float strength = (0.18 + 0.25 * uWind) * (1.0 - oceanFoam);
          vec3 wn = normalize(vec3(-(hx - h0) / e * strength, 1.0, -(hz - h0) / e * strength));
          vec3 viewTilt = (viewMatrix * vec4(wn - vec3(0.0, 1.0, 0.0), 0.0)).xyz;
          normal = normalize(normal + viewTilt);
        }`)
      .replace("#include <opaque_fragment>", `
        #ifdef OCEAN_PLANAR
        {
          vec4 rc = vReflCoord;
          rc.xy += normal.xy * 0.035 * rc.w;
          vec3 refl = texture2DProj(uReflection, rc).rgb;
          float cosV = clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);
          float F = 0.02 + 0.98 * pow(1.0 - cosV, 5.0);
          outgoingLight = mix(outgoingLight, refl, min(F, 0.75) * (1.0 - oceanFoam) * uReflStrength);
        }
        #endif
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => "ocean-" + (withWaves ? "w" : "f") + (planar ? "p" : "");
  return mat;
}

/**
 * Mirrors the camera about the water plane (three's Reflector construction:
 * reflected position, target and up, with an oblique near plane so nothing
 * below the water is drawn) and renders the scene into `target`.
 */
class PlanarMirror {
  readonly camera = new THREE.PerspectiveCamera();
  readonly target: THREE.WebGLRenderTarget;
  private readonly normal = new THREE.Vector3(0, 1, 0);
  private readonly point = new THREE.Vector3(0, WATER_LEVEL, 0);
  private readonly plane = new THREE.Plane();
  private readonly clip = new THREE.Vector4();
  private readonly q = new THREE.Vector4();
  private readonly v = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly camPos = new THREE.Vector3();
  private readonly rot = new THREE.Matrix4();
  readonly textureMatrix = new THREE.Matrix4();
  readonly plainProjection = new THREE.Matrix4();
  readonly obliqueProjection = new THREE.Matrix4();

  constructor() {
    this.target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: true });
    this.target.texture.generateMipmaps = false;
  }

  /** Returns false when the camera is under the water (nothing to reflect). */
  update(cam: THREE.PerspectiveCamera): boolean {
    this.camPos.setFromMatrixPosition(cam.matrixWorld);
    this.v.subVectors(this.point, this.camPos);
    if (this.v.dot(this.normal) > 0) return false;
    this.v.reflect(this.normal).negate().add(this.point);
    this.rot.extractRotation(cam.matrixWorld);
    this.look.set(0, 0, -1).applyMatrix4(this.rot).add(this.camPos);
    const t = new THREE.Vector3().subVectors(this.point, this.look).reflect(this.normal).negate().add(this.point);
    const vc = this.camera;
    vc.position.copy(this.v);
    vc.up.set(0, 1, 0).applyMatrix4(this.rot).reflect(this.normal);
    vc.lookAt(t);
    vc.far = cam.far;
    vc.near = cam.near;
    vc.updateMatrixWorld();
    vc.projectionMatrix.copy(cam.projectionMatrix);
    this.plainProjection.copy(cam.projectionMatrix);
    // Oblique near plane (Lengyel) so geometry under the water is clipped.
    this.plane.setFromNormalAndCoplanarPoint(this.normal, this.point).applyMatrix4(vc.matrixWorldInverse);
    this.clip.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant);
    const e = vc.projectionMatrix.elements;
    this.q.set((Math.sign(this.clip.x) + e[8]) / e[0], (Math.sign(this.clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    this.clip.multiplyScalar(2 / this.clip.dot(this.q));
    e[2] = this.clip.x; e[6] = this.clip.y; e[10] = this.clip.z + 1 - 0.003; e[14] = this.clip.w;
    vc.projectionMatrixInverse.copy(vc.projectionMatrix).invert();
    this.obliqueProjection.copy(vc.projectionMatrix);
    this.textureMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(vc.projectionMatrix).multiply(vc.matrixWorldInverse);
    return true;
  }

  dispose(): void {
    this.target.dispose();
  }
}

export function Ocean({ quality, reflectionScale = 0 }: { quality: "flat" | "waves" | "full"; reflectionScale?: number }) {
  const withWaves = quality !== "flat";
  const planar = reflectionScale > 0;
  const { gl, scene, camera, size } = useThree();
  const mesh = useRef<THREE.Mesh>(null);
  const geometry = useMemo(
    () => (withWaves ? buildOceanGeometry(1800, 1700, quality === "full" ? 240 : 140, quality === "full" ? 160 : 90) : buildOceanGeometry(1800, 1700, 8, 8)),
    [withWaves, quality],
  );
  const material = useMemo(() => buildOceanMaterial(withWaves, planar), [withWaves, planar]);
  const mirror = useMemo(() => (planar ? new PlanarMirror() : null), [planar]);
  useEffect(() => () => { geometry.dispose(); material.dispose(); }, [geometry, material]);
  useEffect(() => {
    if (!mirror) return;
    const dpr = gl.getPixelRatio();
    mirror.target.setSize(Math.max(64, Math.round(size.width * dpr * reflectionScale)), Math.max(64, Math.round(size.height * dpr * reflectionScale)));
    oceanUniforms.uReflection.value = mirror.target.texture;
    return () => {
      oceanUniforms.uReflection.value = null;
      mirror.dispose();
    };
  }, [mirror, gl, size.width, size.height, reflectionScale]);

  useFrame((_, dt) => {
    oceanUniforms.uTime.value += Math.min(dt, 0.1);
    const wind = environmentRuntime.wind;
    oceanUniforms.uWind.value = wind;
    oceanUniforms.uWaveScale.value = 0.55 + wind * 1.1;
    oceanUniforms.uFlow.value = useSettingsStore.getState().graphics.waterFlow ? 1 : 0;
    const enabled = mirror && useSettingsStore.getState().graphics.reflections;
    oceanUniforms.uReflStrength.value = enabled ? 1 : 0;
    if (!enabled || !mesh.current) return;
    // Skip the mirror pass when no water is in view (e.g. looking inland).
    camera.updateMatrixWorld();
    viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(viewProj);
    if (!frustum.intersectsBox(WATER_BOX)) {
      reflectionStats.skipped++;
      return;
    }
    if (!mirror.update(camera as THREE.PerspectiveCamera)) {
      oceanUniforms.uReflStrength.value = 0;
      return;
    }
    oceanUniforms.uReflMatrix.value.copy(mirror.textureMatrix);
    // Draw the mirrored scene: no ocean, no shadow-map re-render. The sky
    // dome sits at the far plane, which the oblique projection skews, so it
    // is drawn first with the plain projection (its own layer), then the
    // world with the oblique clip on top without clearing colour.
    const prevTarget = gl.getRenderTarget();
    const prevShadow = gl.shadowMap.autoUpdate;
    const prevXr = gl.xr.enabled;
    const prevAutoClear = gl.autoClear;
    const prevBackground = scene.background;
    mesh.current.visible = false;
    gl.shadowMap.autoUpdate = false;
    gl.xr.enabled = false;
    gl.autoClear = false;
    gl.setRenderTarget(mirror.target);
    gl.clear(true, true, true);
    const vc = mirror.camera;
    vc.projectionMatrix.copy(mirror.plainProjection);
    vc.layers.set(REFLECTION_SKY_LAYER);
    gl.render(scene, vc);
    gl.clear(false, true, false);
    vc.projectionMatrix.copy(mirror.obliqueProjection);
    vc.layers.set(0);
    scene.background = null;
    gl.render(scene, vc);
    scene.background = prevBackground;
    gl.setRenderTarget(prevTarget);
    gl.autoClear = prevAutoClear;
    gl.xr.enabled = prevXr;
    gl.shadowMap.autoUpdate = prevShadow;
    mesh.current.visible = true;
    reflectionStats.frames++;
  });
  return <mesh ref={mesh} name="layer:ocean" geometry={geometry} material={material} position={[0, WATER_LEVEL, 0]} renderOrder={1} />;
}

/** Sky objects also live on this layer so the mirror can draw them unclipped. */
export const REFLECTION_SKY_LAYER = 5;

/** Read by the debug bridge / browser checks. */
export const reflectionStats = { frames: 0, skipped: 0 };

const WATER_BOX = new THREE.Box3(new THREE.Vector3(-1800, WATER_LEVEL - 2, BEACH_START_Z - 4), new THREE.Vector3(1800, WATER_LEVEL + 2, BEACH_START_Z + 1700));
const frustum = new THREE.Frustum();
const viewProj = new THREE.Matrix4();
