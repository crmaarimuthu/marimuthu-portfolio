"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { patchSurfaceMaterial, surfaceTextures } from "@/engine/materials/materialLibrary";
import { terrainHeight, terrainSplat } from "./terrain";

/**
 * Natural ground: one displaced grid whose vertices are distributed
 * quadratically (dense around the city, coarse at the horizon), so the
 * whole landscape (plateau, beach, hills, mountains) is one draw call.
 * Shading splats scanned grass / sand / rock by per-vertex weights from
 * the same pure model the player walks on (terrain.ts).
 */
export function buildTerrainGeometry(radius: number, segments: number): THREE.BufferGeometry {
  const n = segments + 1;
  const positions = new Float32Array(n * n * 3);
  const splat = new Float32Array(n * n * 2);
  const coord = (i: number) => {
    const u = (i / segments) * 2 - 1;
    return Math.sign(u) * radius * u * u;
  };
  // Pass 1: heights (one terrainHeight call per vertex).
  const xs = new Float32Array(n), heights = new Float32Array(n * n);
  for (let i = 0; i < n; i++) xs[i] = coord(i);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) heights[j * n + i] = terrainHeight(xs[i], xs[j]);
  }
  // Pass 2: slope from grid neighbours (was 4 extra noise evaluations per
  // vertex: 6.6 s of main-thread time on the profiled laptop).
  for (let j = 0; j < n; j++) {
    const j0 = Math.max(0, j - 1), j1 = Math.min(segments, j + 1);
    for (let i = 0; i < n; i++) {
      const i0 = Math.max(0, i - 1), i1 = Math.min(segments, i + 1);
      const k = j * n + i;
      const x = xs[i], z = xs[j], y = heights[k];
      positions[k * 3] = x;
      positions[k * 3 + 1] = y;
      positions[k * 3 + 2] = z;
      const dx = (heights[j * n + i1] - heights[j * n + i0]) / Math.max(1e-3, xs[i1] - xs[i0]);
      const dz = (heights[j1 * n + i] - heights[j0 * n + i]) / Math.max(1e-3, xs[j1] - xs[j0]);
      const w = terrainSplat(x, z, y, Math.hypot(dx, dz));
      splat[k * 2] = w.sand;
      splat[k * 2 + 1] = w.rock;
    }
  }
  const index: number[] = [];
  for (let j = 0; j < segments; j++) {
    for (let i = 0; i < segments; i++) {
      const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
      index.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("aSplat", new THREE.BufferAttribute(splat, 2));
  // Box-UV is generated in the shader; uv exists only for the aoMap varying setup.
  geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(n * n * 2), 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function buildTerrainMaterial(): THREE.MeshStandardMaterial {
  const grass = surfaceTextures("grass");
  const sand = surfaceTextures("sand");
  const rock = surfaceTextures("rock");
  const mat = new THREE.MeshStandardMaterial({
    map: grass.color, normalMap: grass.normal, roughnessMap: grass.arm, metalnessMap: grass.arm, aoMap: grass.arm,
    color: "#c8d2b0", roughness: 1, metalness: 1,
    // Pushed back in depth so roads/kerbs/markings laid on the plateau
    // never z-fight with it, even with a 2 km far plane.
    polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 4,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.tSand = { value: sand.color };
    shader.uniforms.tRock = { value: rock.color };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 aSplat;\nvarying vec2 vSplat;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSplat = aSplat;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D tSand;\nuniform sampler2D tRock;\nvarying vec2 vSplat;")
      .replace("#include <map_fragment>", `#include <map_fragment>
        #ifdef USE_MAP
          // Height-aware blend: grass survives in the sand's hollows.
          float grassH = texture2D(map, vMapUv * 0.5).g;
          float sandW = smoothstep(0.0, 1.0, clamp(vSplat.x * 1.6 - grassH * 0.6, 0.0, 1.0));
          float rockW = smoothstep(0.0, 1.0, clamp(vSplat.y * 1.4 - grassH * 0.4, 0.0, 1.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(tSand, vMapUv * 0.8).rgb, sandW);
          diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(tRock, vMapUv * 0.35).rgb * 0.9, rockW);
        #endif`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.92, vSplat.x);`);
  };
  patchSurfaceMaterial(mat, { tileMeters: 3, wettable: true, puddles: 0.15, macroVariation: 0.35 });
  const key = mat.customProgramCacheKey;
  mat.customProgramCacheKey = () => "terrain-" + key();
  return mat;
}

export function Terrain({ segments = 256, radius = 1400 }: { segments?: number; radius?: number }) {
  const geometry = useMemo(() => buildTerrainGeometry(radius, segments), [radius, segments]);
  const material = useMemo(() => buildTerrainMaterial(), []);
  useEffect(() => () => { geometry.dispose(); material.dispose(); }, [geometry, material]);
  // Drawn after the city's opaque geometry (default renderOrder 0) so the
  // splat shader is not paid underneath roads, kerbs and buildings.
  return <mesh name="layer:terrain" geometry={geometry} material={material} receiveShadow renderOrder={900} />;
}
