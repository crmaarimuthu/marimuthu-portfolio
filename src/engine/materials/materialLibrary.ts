import * as THREE from "three";

/**
 * Physically based material library.
 *
 * Texture sets are CC0 scans from Poly Haven (see assets/ASSET_LICENSES.md
 * and public/textures/pbr/manifest.json), re-encoded at 1K by
 * tools/fetch_pbr_textures.py: color (sRGB), OpenGL normal, ARM
 * (R = ambient occlusion, G = roughness, B = metalness — glTF packing).
 *
 * Shader patches (onBeforeCompile, shared uniforms):
 *  - World-space "box" UVs in metres, so one material tiles correctly on
 *    any road/wall size without per-mesh UVs or texture clones.
 *  - Macro variation: a low-frequency resample of the albedo breaks up
 *    visible tiling repetition.
 *  - Wetness: rain darkens porous albedo, lowers roughness and forms
 *    puddles (flat normal, near-mirror roughness) in low spots of the
 *    surface's own roughness map — reflections then come from the sky IBL.
 */
export type SurfaceSlot =
  | "asphalt" | "sidewalk" | "grass" | "sand" | "plaster" | "brick" | "wood_floor" | "concrete" | "rock" | "roof" | "bark";

export interface SurfaceOptions {
  /** Metres covered by one texture repeat. */
  tileMeters: number;
  tint?: THREE.ColorRepresentation;
  /** Reacts to rain (roads, pavements, roofs). */
  wettable?: boolean;
  /** Strength of puddle formation (0..1); only meaningful when wettable. */
  puddles?: number;
  normalScale?: number;
  roughnessBias?: number;
  macroVariation?: number;
}

/** Shared uniforms: one object referenced by every patched shader. */
export const sharedMaterialUniforms = {
  uWetness: { value: 0 },
  uTime: { value: 0 },
};

/**
 * ImageBitmapLoader decodes JPEGs off the main thread (createImageBitmap).
 * With TextureLoader the decode happened synchronously inside the first
 * texImage2D: 3.2 s of main-thread time for the 33 surface maps on the
 * test laptop (startup CPU profile, docs/testing/PERFORMANCE_REPORT.md).
 * The bitmap is flipped at decode time so UVs match the previous
 * TextureLoader (flipY) orientation.
 */
const bitmapLoader = typeof window !== "undefined" && typeof createImageBitmap === "function"
  ? new THREE.ImageBitmapLoader().setOptions({ imageOrientation: "flipY", premultiplyAlpha: "none" })
  : null;
const fallbackLoader = typeof window !== "undefined" ? new THREE.TextureLoader() : null;
const textureCache = new Map<string, THREE.Texture>();
const pendingLoads = new Set<Promise<void>>();

/** Resolves when every surface texture requested so far has decoded (or failed). */
export function surfaceTexturesSettled(): Promise<void> {
  return Promise.all([...pendingLoads]).then(() => undefined);
}

/** Every cached surface texture (ShaderWarmup pre-uploads them). */
export function cachedSurfaceTextures(): THREE.Texture[] {
  return [...textureCache.values()];
}
let maxAnisotropy = 4;

export function setMaterialAnisotropy(value: number): void {
  maxAnisotropy = value;
  for (const t of textureCache.values()) {
    t.anisotropy = value;
    t.needsUpdate = true;
  }
}

function loadTexture(url: string, srgb: boolean): THREE.Texture {
  const key = url + (srgb ? "#srgb" : "");
  const cached = textureCache.get(key);
  if (cached) return cached;
  let tex: THREE.Texture;
  if (bitmapLoader) {
    tex = new THREE.Texture();
    tex.flipY = false;
    const p = bitmapLoader.loadAsync(url).then(
      (bitmap) => {
        tex.image = bitmap;
        tex.needsUpdate = true;
      },
      () => undefined,
    );
    pendingLoads.add(p);
    void p.finally(() => pendingLoads.delete(p));
  } else {
    tex = fallbackLoader ? fallbackLoader.load(url) : new THREE.Texture();
  }
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = maxAnisotropy;
  textureCache.set(key, tex);
  return tex;
}

export function surfaceTextures(slot: SurfaceSlot) {
  const base = `/textures/pbr/${slot}`;
  return {
    color: loadTexture(`${base}/color.jpg`, true),
    normal: loadTexture(`${base}/normal.jpg`, false),
    arm: loadTexture(`${base}/arm.jpg`, false),
  };
}

const materialCache = new Map<string, THREE.MeshStandardMaterial>();

/** Cached per (slot, options): materials are shared across meshes. */
export function getSurfaceMaterial(slot: SurfaceSlot, options: SurfaceOptions): THREE.MeshStandardMaterial {
  const key = slot + JSON.stringify(options);
  const cached = materialCache.get(key);
  if (cached) return cached;
  const t = surfaceTextures(slot);
  const mat = new THREE.MeshStandardMaterial({
    map: t.color,
    normalMap: t.normal,
    roughnessMap: t.arm,
    metalnessMap: t.arm,
    aoMap: t.arm,
    aoMapIntensity: 0.9,
    roughness: 1,
    metalness: 1,
    color: options.tint ?? "#ffffff",
    normalScale: new THREE.Vector2(options.normalScale ?? 1, options.normalScale ?? 1),
  });
  patchSurfaceMaterial(mat, options);
  materialCache.set(key, mat);
  return mat;
}

/** Applies world-space UVs + macro variation + optional wetness to any MeshStandardMaterial. */
export function patchSurfaceMaterial(mat: THREE.MeshStandardMaterial, options: SurfaceOptions): void {
  const tile = 1 / Math.max(0.05, options.tileMeters);
  const wettable = options.wettable ?? false;
  const puddles = options.puddles ?? 0.5;
  const macro = options.macroVariation ?? 0.22;
  const roughBias = options.roughnessBias ?? 0;
  const previous = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    previous?.call(mat, shader, renderer);
    shader.uniforms.uWetness = sharedMaterialUniforms.uWetness;
    // Per-material tuning lives in uniforms (not in the GLSL text) so every
    // surface shares ONE compiled program per (wettable) variant: shader
    // compile/link dominated load time on ANGLE/D3D11 (PERFORMANCE_REPORT).
    shader.uniforms.uTile = { value: tile };
    shader.uniforms.uMacro = { value: macro };
    shader.uniforms.uPuddles = { value: puddles };
    shader.uniforms.uRoughBias = { value: roughBias };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vSurfWorldPos;\nvarying vec3 vSurfWorldNormal;\nuniform float uTile;")
      .replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>
        vec4 surfWP = vec4(transformed, 1.0);
        vec3 surfN = objectNormal;
        #ifdef USE_INSTANCING
          surfWP = instanceMatrix * surfWP;
          surfN = mat3(instanceMatrix) * surfN;
        #endif
        surfWP = modelMatrix * surfWP;
        vSurfWorldPos = surfWP.xyz;
        vSurfWorldNormal = normalize(mat3(modelMatrix) * surfN);
        vec3 an = abs(vSurfWorldNormal);
        vec2 surfUv = an.y > max(an.x, an.z) ? surfWP.xz : (an.x > an.z ? surfWP.zy : surfWP.xy);
        surfUv *= uTile;
        #ifdef USE_MAP
          vMapUv = surfUv;
        #endif
        #ifdef USE_NORMALMAP
          vNormalMapUv = surfUv;
        #endif
        #ifdef USE_ROUGHNESSMAP
          vRoughnessMapUv = surfUv;
        #endif
        #ifdef USE_METALNESSMAP
          vMetalnessMapUv = surfUv;
        #endif
        #ifdef USE_AOMAP
          vAoMapUv = surfUv;
        #endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vSurfWorldPos;
        varying vec3 vSurfWorldNormal;
        uniform float uWetness;
        uniform float uTile;
        uniform float uMacro;
        uniform float uPuddles;
        uniform float uRoughBias;
        float surfPuddle = 0.0;`,
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        #ifdef USE_MAP
          // Macro variation: very low-frequency resample breaks visible tiling.
          float macroA = texture2D(map, vMapUv * 0.071 + vec2(0.37, 0.11)).g;
          float macroB = texture2D(map, vMapUv * 0.013 + vec2(0.71, 0.53)).g;
          diffuseColor.rgb *= mix(1.0, 0.72 + 0.62 * (macroA * 0.6 + macroB * 0.4), uMacro);
        #endif
        ${wettable ? `
          #ifdef USE_ROUGHNESSMAP
            float pud = texture2D(roughnessMap, vRoughnessMapUv * 0.09).g;
            float up = smoothstep(0.6, 0.9, vSurfWorldNormal.y);
            surfPuddle = up * step(0.001, uPuddles) * smoothstep(0.62 - uPuddles * 0.35 * uWetness, 0.42, pud) * smoothstep(0.25, 0.9, uWetness);
          #endif
          // Wet porous surfaces darken (water fills micro-pores).
          diffuseColor.rgb *= mix(1.0, 0.58, uWetness * 0.85);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.75, surfPuddle);
        ` : ""}`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + uRoughBias, 0.04, 1.0);
        ${wettable ? `
          roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.45, uWetness);
          roughnessFactor = mix(roughnessFactor, 0.05, surfPuddle);
        ` : ""}`,
      )
      .replace(
        "#include <metalnessmap_fragment>",
        // Scanned dielectrics: ignore noisy B channel, force non-metal.
        "#include <metalnessmap_fragment>\nmetalnessFactor = 0.0;",
      );
    if (wettable) {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        // Standing water is optically flat.
        normal = normalize(mix(normal, normalize(nonPerturbedNormal), surfPuddle));`,
      );
    }
  };
  mat.customProgramCacheKey = () => `surf-${wettable}`;
  mat.needsUpdate = true;
}

/** Releases every cached texture/material (route unmount). */
export function disposeMaterialLibrary(): void {
  for (const m of materialCache.values()) m.dispose();
  for (const t of textureCache.values()) t.dispose();
  materialCache.clear();
  textureCache.clear();
}
