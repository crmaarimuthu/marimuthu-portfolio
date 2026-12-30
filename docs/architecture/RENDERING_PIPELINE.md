# Rendering pipeline

Stack: three 0.185 (WebGL2), R3F 9, drei 10, postprocessing through
`@react-three/postprocessing` 3.

## Frame

```
Shadow pass (sun only, PCF; map size from preset; skipped on LOW)
  → Opaque pass, front-to-back
       sky renderOrder 1000 and terrain 900 draw last for early-Z
  → Transparent pass (ocean shallows, rain, alpha-tested foliage)
  → LOW:      renderer ACES tone mapping straight to the canvas
    MEDIUM+:  EffectComposer, HalfFloat buffers:
              N8AO → Bloom (threshold 1.0) → DoF → camera motion blur
              → exposure + ACES (custom FilmicToneMapEffect) → SMAA → vignette
```

The R3F `EffectComposer` forces `NoToneMapping` on the renderer, so on
MEDIUM and above tone mapping runs inside the chain. On LOW,
three's ACES applies an internal 1/0.6 exposure gain, which
`WorldEnvironment` cancels with `gl.toneMappingExposure = exposure × 0.6`
so both paths match in brightness.

## Lighting

- **Sun**: a directional light from `solar.ts`, using latitude and time of day. It casts shadows, with a soft radius of 3 or 1 set by `graphics.softShadows`. These are not PCSS shadows: the radius is fixed.
- **Sky**:
  - Preetham `Sky` mesh.
  - Procedural cloud dome (`SkyDome.ts`): fbm octaves with a few light steps per preset. This is a 2.5D dome, not volumetric ray-marching through a 3D volume.
  - Stars at night.
- **IBL**:
  - A PMREM bake of a small sky scene, run at mount and again when the sun moves enough or the weather changes.
  - `environmentIntensity` is lowered at night and when overcast.
- **Hemisphere fill** with a twilight boost.
- **Local lights**:
  - Emitters such as street lamps are only data (`cityLightEmitters.ts`).
  - `LightPool` keeps a fixed number of real `PointLight`s (0/2/4/6 per preset) and moves them to the nearest emitters, so the light count, and therefore the shader programs, never change.
  - Everything else glows through emissive materials plus bloom.

## Materials

`engine/materials/materialLibrary.ts` provides the shared PBR materials:

- Poly Haven CC0 scans at 1K: colour, normal, and ARM (AO, roughness, metalness).
- World-space box UVs in metres.
- Macro-variation resampling.
- Rain wetness and puddles.

Per-material tuning is held in uniforms (`uMacro`, `uPuddles`,
`uRoughBias`), and `customProgramCacheKey` is `surf-<wettable>`. As a
result, dozens of materials share two programs.

Facades, terrain, ocean and foliage layer their own `onBeforeCompile`
patches on top, each with its own cache-key prefix.

Vehicles use `MeshPhysicalMaterial` with clearcoat 1 and clearcoat
roughness 0.06.

## Techniques: status and toggles

| Technique | Where | Toggle | Status |
|---|---|---|---|
| PBR metal/rough, normal maps, ARM | material library | preset (textures always on) | Implemented and verified (screenshots) |
| IBL from live sky | WorldEnvironment | none | Implemented and verified |
| HDR emissive + bloom | PostFX | `graphics.bloom` | Implemented and verified (night MEDIUM screenshot) |
| ACES + sRGB output | PostFX / renderer | none | Implemented and verified |
| Shadow maps (PCF) | Scene / sun | preset `shadows` | Implemented and verified (MEDIUM screenshots) |
| Soft shadow radius | WorldEnvironment | `graphics.softShadows` | Implemented but not verified visually |
| PCSS | none | none | Not implemented |
| SSAO (N8AO) | PostFX | `graphics.ambientOcclusion` (HIGH/ULTRA only) | Implemented but not verified (no HIGH screenshots on this GPU) |
| Depth of field | PostFX | `graphics.depthOfField` | Implemented but not verified |
| Camera motion blur | customEffects | `graphics.motionBlur` | Implemented but not verified |
| Clearcoat | VehicleModel | none | Implemented and verified (visible on car paint) |
| Ocean (Gerstner, foam, depth colour) | Ocean.tsx | preset `waterQuality` | Implemented but not verified (no screenshot faces the sea) |
| FFT ocean | none | none | Not implemented |
| Planar or screen-space reflections | none | none | Not implemented (glass and puddles reflect the IBL only) |
| Volumetric light / god rays | none | none | Not implemented |
| Clouds | SkyDome.ts | `graphics.clouds`, preset `cloudSteps` | Partially implemented (2.5D dome, not ray-marched volume) |
| Fog | WorldEnvironment | follows weather | Implemented and verified |
| GPU particles (rain) | Rain.tsx | preset | Implemented and verified (rain screenshot) |
| Wet roads and puddles | material library | weather | Implemented, puddles not visually verified |
| Dynamic resolution | DynamicResolution.tsx | `graphics.dynamicResolution` | Implemented and verified (render scale 0.68 in metrics) |
| Hardware ray tracing, global illumination | none | none | Not implemented and not claimed |

The measured cost of each layer and effect is in `docs/testing/PERFORMANCE_REPORT.md`
§3, including why those numbers are unreliable on the test laptop.

## Startup: shader compile

`ShaderWarmup` (mounted last) does the following:

1. Pauses the frame loop.
2. Calls `gl.compileAsync(scene, camera)`, using `KHR_parallel_shader_compile`. When the composer is active it compiles against a HalfFloat render target, because the program key depends on the output colour space.
3. Resumes the loop and sets `performanceRuntime.shadersReady`.

A 25 s safety timeout resumes rendering even if the compile promise
never settles. `DynamicResolution` does not judge frame times until
`shadersReady`, so compile stalls do not trigger a false downgrade.
`gl.debug.checkShaderErrors` is off in production.

**Known limitation:** an ~8–9 s stall remains while the world first mounts.
During it, the GPU process translates the shaders to HLSL through ANGLE.
