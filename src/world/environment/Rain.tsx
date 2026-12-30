"use client";
/* eslint-disable react-hooks/immutability -- R3F render resources (three.js lights, materials, camera, renderer) are imperative objects owned by this component and mutated in useFrame, outside React rendering; this is the documented react-three-fiber pattern. */

import { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { environmentRuntime } from "./environmentRuntime";

/**
 * GPU particle rain: `count` camera-facing streaks in ONE instanced draw
 * call. Each drop's position is a pure function of (seed, time) evaluated
 * in the vertex shader and wrapped inside a box that travels with the
 * camera, so the CPU does no per-particle work and the volume never runs
 * out of drops. Wind slants the streaks; intensity fades drops in/out.
 * Ground splashes are a second instanced layer (short-lived expanding
 * rings) on HIGH/ULTRA.
 */
const BOX = new THREE.Vector3(36, 22, 36);

export function Rain({ count, splashes }: { count: number; splashes: number }) {
  const camera = useThree((s) => s.camera);
  const { mesh, material } = useMemo(() => {
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    const seeds = new Float32Array(count * 4);
    // Deterministic LCG: identical rain layout every run (pure render, reproducible captures).
    let state = 0x9e3779b9;
    const rnd = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < count; i++) {
      seeds[i * 4] = rnd();
      seeds[i * 4 + 1] = rnd();
      seeds[i * 4 + 2] = rnd();
      seeds[i * 4 + 3] = 0.75 + rnd() * 0.5;
    }
    geo.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seeds, 4));
    geo.instanceCount = count;
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      uniforms: {
        uTime: { value: 0 },
        uCam: { value: new THREE.Vector3() },
        uBox: { value: BOX },
        uIntensity: { value: 0 },
        uWind: { value: new THREE.Vector2(1.5, 0.6) },
        uColor: { value: new THREE.Color("#c8d4df") },
      },
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        uniform float uTime, uIntensity;
        uniform vec3 uCam, uBox;
        uniform vec2 uWind;
        varying float vAlpha;
        varying vec2 vUv;
        void main() {
          float speed = 9.5 * aSeed.w;
          vec3 p = vec3(aSeed.x, 1.0 - fract(aSeed.y + uTime * speed / uBox.y), aSeed.z) * uBox;
          p.xz += uWind * (1.0 - p.y / uBox.y) * 1.2;
          // Wrap the box around the camera.
          p.xz = mod(p.xz - uCam.xz + uBox.xz * 0.5, uBox.xz) + uCam.xz - uBox.xz * 0.5;
          p.y += uCam.y - uBox.y * 0.35;
          // Streak oriented along the fall direction, billboarded around it.
          vec3 fall = normalize(vec3(uWind.x * 0.12, -1.0, uWind.y * 0.12));
          vec3 toCam = normalize(cameraPosition - p);
          vec3 side = normalize(cross(fall, toCam));
          float len = 0.55 * aSeed.w;
          vec3 world = p + side * position.x * 0.012 - fall * position.y * len;
          vAlpha = step(aSeed.x * 0.999, uIntensity) * 0.32 * smoothstep(40.0, 6.0, distance(cameraPosition, p));
          vUv = position.xy + vec2(0.5, 0.0);
          gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying float vAlpha;
        varying vec2 vUv;
        void main() {
          float a = vAlpha * (1.0 - abs(vUv.x - 0.5) * 2.0) * smoothstep(0.0, 0.3, vUv.y);
          if (a < 0.003) discard;
          gl_FragColor = vec4(uColor, a);
          #include <colorspace_fragment>
        }`,
    });
    const m = new THREE.Mesh(geo, mat);
    m.frustumCulled = false;
    m.renderOrder = 10;
    return { mesh: m, material: mat };
  }, [count]);

  const splash = useMemo(() => (splashes > 0 ? createSplashes(splashes) : null), [splashes]);

  useEffect(() => () => {
    mesh.geometry.dispose();
    material.dispose();
    splash?.mesh.geometry.dispose();
    splash?.material.dispose();
  }, [mesh, material, splash]);

  useFrame(() => {
    const rt = environmentRuntime;
    const visible = rt.rain > 0.01;
    mesh.visible = visible;
    if (splash) splash.mesh.visible = visible;
    if (!visible) return;
    const u = material.uniforms;
    u.uTime.value = rt.time;
    u.uCam.value.copy(camera.position);
    u.uIntensity.value = rt.rain;
    u.uWind.value.set(1 + rt.wind * 3, 0.4 + rt.wind);
    const night = rt.nightFactor;
    u.uColor.value.setRGB(0.78 - 0.5 * night, 0.83 - 0.5 * night, 0.88 - 0.45 * night);
    if (splash) {
      splash.material.uniforms.uTime.value = rt.time;
      splash.material.uniforms.uCam.value.copy(camera.position);
      splash.material.uniforms.uIntensity.value = rt.rain;
    }
  });

  return (
    <>
      <primitive object={mesh} />
      {splash && <primitive object={splash.mesh} />}
    </>
  );
}

function createSplashes(count: number) {
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3));
  geo.setIndex([0, 2, 1, 0, 3, 2]);
  const seeds = new Float32Array(count * 3);
  for (let i = 0; i < count * 3; i++) seeds[i] = Math.random();
  geo.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seeds, 3));
  geo.instanceCount = count;
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uIntensity: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute vec3 aSeed;
      uniform float uTime, uIntensity;
      uniform vec3 uCam;
      varying vec2 vLocal;
      varying float vLife;
      void main() {
        float cycle = 0.55;
        float t = fract(uTime / cycle + aSeed.z);
        float cell = floor(uTime / cycle + aSeed.z);
        vec2 jitter = fract(vec2(sin(cell * 12.9 + aSeed.x * 78.2), sin(cell * 39.3 + aSeed.y * 11.7)) * 43758.5);
        vec2 p = (vec2(aSeed.x, aSeed.y) + jitter * 0.15) * 24.0 - 12.0 + floor(uCam.xz);
        float r = 0.02 + 0.09 * t;
        vLocal = position.xz;
        vLife = (1.0 - t) * step(aSeed.x, uIntensity);
        gl_Position = projectionMatrix * viewMatrix * vec4(p.x + position.x * r, 0.03, p.y + position.z * r, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vLocal;
      varying float vLife;
      void main() {
        float d = length(vLocal);
        float ring = smoothstep(0.65, 0.85, d) * (1.0 - smoothstep(0.85, 1.0, d));
        float a = ring * vLife * 0.35;
        if (a < 0.004) discard;
        gl_FragColor = vec4(vec3(0.8, 0.85, 0.9), a);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  return { mesh, material };
}
