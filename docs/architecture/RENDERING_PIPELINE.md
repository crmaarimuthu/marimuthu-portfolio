# Rendering pipeline

**Stack:** three 0.185 (WebGL2), R3F 9, drei 10, and postprocessing 6
through `@react-three/postprocessing` 3.

**Test machine:** all evidence comes from one laptop with an Intel UHD
620. Auto quality picks LOW there. HIGH runs at about 2–6 FPS, so it was
used for screenshots only. HIGH and ULTRA have not been seen running on
suitable hardware.

## Frame

```
Shadow pass   sun only; map size from the preset; skipped on LOW
              PCF, or PCSS on HIGH/ULTRA
→ Mirror pass HIGH/ULTRA, ocean in view only:
              sky drawn with a plain projection, then the world with an
              oblique near plane, into a reduced HDR target
→ Opaque      front to back; the sky (renderOrder 1000) and the terrain
              (900) draw last so early-Z rejects them
→ Transparent ocean shallows, rain, GPU particles; foliage is alpha-tested
→ LOW:        renderer ACES tone mapping, straight to the canvas
  MEDIUM+:    EffectComposer with HalfFloat buffers:
              N8AO → volumetric light → Bloom → DoF → camera motion blur
              → exposure + ACES (FilmicToneMapEffect) → SMAA → vignette
```

The R3F `EffectComposer` forces `NoToneMapping` on the renderer, so on
MEDIUM and above tone mapping runs inside the chain. On LOW, three's
ACES applies an internal 1/0.6 exposure gain. `WorldEnvironment` cancels
it with `gl.toneMappingExposure = exposure × 0.6`, so both paths match in
brightness.

### Preset gates (`config/quality.ts`)

| Field | LOW | MEDIUM | HIGH | ULTRA |
|---|---|---|---|---|
| Shadow map | off | 1024 | 2048 | 4096 |
| Post-processing | no | yes | yes | yes |
| SSAO | off | off | half res | full res |
| Volumetric-light samples | 0 | 0 | 24 | 40 |
| Mirror target scale | 0 | 0 | 0.35 | 0.5 |
| PCSS | no | no | yes | yes |
| Cloud ray-march steps | 0 (2.5D dome) | 0 (2.5D dome) | 24 | 40 |
| Particle budget | 0 | 600 | 1500 | 3000 |
| Anti-aliasing | none | SMAA | SMAA | SMAA |

Every technique also has a toggle in Settings → Graphics
(`useSettingsStore.graphics`).

## Lighting

- **Sun**
  - A directional light placed by `solar.ts` from latitude and time of day.
  - One shadow camera, snapped to the player. There are no cascades.
- **Sky and IBL**
  - The Preetham `Sky` is baked to PMREM at mount and again when the sun moves or the weather changes.
  - `environmentIntensity` is scaled by `skyIrradianceScale(sunY)`, because Preetham is about 2.3× brighter at noon than at 16:30 and washed the frame out.
  - The intensity is also lowered at night and when overcast.
- **Hemisphere fill**, with a twilight boost.
- **Local lights**
  - Street lamps and similar emitters are data only.
  - `LightPool` moves a fixed number of real `PointLight`s (0/2/4/6 per preset) to the nearest emitters, so the light count, and therefore the program count, never changes.
  - Everything else glows through emissive materials plus bloom.

## Materials

- **Shared PBR library.** `engine/materials/materialLibrary.ts` holds Poly Haven CC0 scans at 1K (colour, normal, and ARM = AO / roughness / metalness).
  - UVs are world-space boxes in metres.
  - Macro variation hides tiling.
  - Rain adds wetness and puddles.
  - Per-material tuning lives in uniforms. `customProgramCacheKey` is `surf-<wettable>`, so dozens of materials share two programs.
- **Facades** (`ProceduralBuildings`) add, through `onBeforeCompile`:
  - window grids, frames, storefronts and night windows
  - the edge bevel and wear: normals tilt toward the facade tangent within 0.12 m of corners and the roofline, and the colour is lightened slightly. This is a shading bevel only; the geometry is still a box.
- **Ocean**: Gerstner waves, depth colour, foam, the planar mirror and a surf-zone flow map. See the matrix below.
- **Vehicles**: `MeshPhysicalMaterial` with clearcoat 1 and clearcoat roughness 0.06.
- **Shadows**: `shadows="percentage"` on the Canvas. `shadows={true}` made R3F reset the shadow type on every re-render, which compiled every lit program twice (see PERFORMANCE_REPORT).

## The 38 requested techniques

Status values are the ones defined in `docs/implementation/IMPLEMENTATION_STATUS.md`:

- **V**: implemented and verified
- **I**: implemented but not verified
- **P**: partially implemented
- **N**: not implemented

The "approximation" notes say what the technique is not. Screenshot pairs
are in `docs/testing/screenshots/v3-techniques/` and are described in
VISUAL_COMPARISON. Measured costs are in PERFORMANCE_REPORT §3.

### A. Automotive and city (12)

| # | Technique | Status | Implementation and evidence |
|---|---|---|---|
| A1 | PBR | V | Metal/rough material library on all surfaces. Visible in every screenshot. |
| A2 | Normal mapping | V | Scan normal maps on roads, paving and facades. Visible in the road cracks. |
| A3 | Alpha mapping | V | Alpha-tested leaf cards (canvas atlas). Visible on the trees. |
| A4 | Shadow mapping | V | Sun PCF, on MEDIUM and above (`shadows-pcf.jpg`). |
| A5 | IBL using HDRI | P | The IBL itself works (`ibl-noon-clear.jpg` vs `ibl-late-clear.jpg`). Its source is a procedural HDR sky baked to PMREM, not a photographic HDRI file. That choice lets the lighting follow the time of day. |
| A6 | Emissive | V | Windows, sign bands and lamp heads (night screenshots). |
| A7 | Planar reflections | V (water) | Mirrored camera with an oblique near plane, used by the ocean on HIGH and ULTRA (`ocean-refl-on/off.jpg`). Glass and puddles still reflect only the IBL. |
| A8 | GPU particles | V | A ring buffer in one draw call: tyre dust, spray and smoke, plus shore mist and spray. Browser check on MEDIUM: 1633 emitted, 82 alive. Also `shore-particles-on/off.jpg`. |
| A9 | Clearcoat | V | Car paint (`assets-car-hero-34.jpg`). |
| A10 | Volumetric lighting | V (approximation) | Screen-space light shafts (a depth-occluded radial march toward the sun) plus Henyey-Greenstein in-scattering (`godrays-on/off.jpg`). There is no froxel or ray-marched participating medium. |
| A11 | HDR bloom | V | Mip-map bloom with threshold 1.0 on the HalfFloat buffer (night). |
| A12 | Motion blur | V (camera only) | Camera-velocity blur (`mb-on/off.jpg`, taken with a camera pan). There are no per-object velocity buffers. |

### B. Architecture (6)

| # | Technique | Status | Implementation and evidence |
|---|---|---|---|
| B1 | Bevelled geometry | P | Shading bevel and edge wear only (`bevel-on/off.jpg`; the difference is subtle). The meshes are not bevelled. |
| B2 | PBR | V | As A1. |
| B3 | GI or approximations | V (approximation) | IBL diffuse irradiance, a hemisphere fill and SSAO. There is no bounce light, no light probes and no lightmaps. |
| B4 | Surface imperfections | V | Scanned albedo and roughness, macro variation, edge wear and rain wetness (`rain-puddles.jpg`). |
| B5 | Volumetric lighting | V (approximation) | As A10. |
| B6 | Depth of field | V | Bokeh DoF focused on the player (`dof-on/off.jpg`). Off by default. |

### C. Ocean (9)

| # | Technique | Status | Implementation and evidence |
|---|---|---|---|
| C1 | High-detail geometry | V | A Gerstner-displaced grid, with vertices packed densely toward the shore: 240 × 160 on HIGH and ULTRA, 140 × 90 on MEDIUM, and a flat 8 × 8 on LOW (ocean screenshots). |
| C2 | PBR | V | Fresnel, a sun specular lobe, depth absorption colour and the IBL. |
| C3 | FFT ocean | N | Gerstner wave sum instead. No FFT spectrum. |
| C4 | GI | V (approximation) | As B3. |
| C5 | Ray-traced water or reflection approximations | V (approximation) | The planar mirror (A7), with Fresnel (capped at 0.75) and wave-distorted lookups. No ray tracing of any kind. |
| C6 | Procedural generation | V | Waves, foam, the coastline, terrain, city and trees are all generated from seeds. |
| C7 | Ray-marched volumetric clouds | V | A cumulus slab at 1.2–2.6 km: Beer-Lambert extinction, a sun march, powder and dual HG phase, IGN jitter. HIGH and ULTRA only (`clouds-marched.jpg` vs `clouds-dome.jpg`). Shapes are soft. |
| C8 | Fluid simulation or water approximations | V (approximation) | Gerstner waves, a shore foam band, the surf flow map (D8) and spray particles. No fluid simulation. |
| C9 | Volumetric lighting | V (approximation) | As A10. |

### D. Nature (11)

| # | Technique | Status | Implementation and evidence |
|---|---|---|---|
| D1 | Displacement mapping | P | Vertex displacement by procedural functions: the terrain heightfield and the ocean waves. No height-texture displacement and no tessellation. |
| D2 | Fractal or branching trees | P | Procedural trunks with one level of branches, in three species. Not recursive or fractal (L-system). |
| D3 | Alpha-masked vegetation | V | As A3. |
| D4 | Procedural textures | V | The leaf atlas (canvas), facade window grids, terrain splat noise and the cloud fbm. |
| D5 | PCSS or alternatives | V | A custom PCSS for three r185's hardware-compare PCF: blocker depth is estimated from comparisons at four depth offsets, and it is selected through the radius uniform, so toggling never recompiles. HIGH and ULTRA (`shadows-pcss.jpg` vs `shadows-pcf.jpg`; subtle). The browser check confirms the patch is installed. |
| D6 | GTAO | P | The alternative is SSAO (N8AO, HIGH and ULTRA, `ao-on/off.jpg`). GTAO itself is not implemented. |
| D7 | Planar reflections | V (water) | As A7. |
| D8 | Water flow maps | I | Two-phase flow-map advection of the surf-zone normals, from a noise flow field. The `flow-on/off.jpg` pair differs, but the water is animated, so a still pair does not isolate the effect. |
| D9 | Particles for mist, spray and dust | V | As A8. |
| D10 | Volumetric lighting | V (approximation) | As A10. |
| D11 | Emissive with bloom | V | As A6 and A11. |

Totals over the 38 rows:

| Status | Count |
|---|---|
| V, including "V (approximation)" and "V (water / camera only)" | 31 |
| P | 5: A5, B1, D1, D2, D6 |
| I | 1: D8 |
| N | 1: C3, FFT ocean |

## Pipeline items

| Item | Status | Note |
|---|---|---|
| WebGPU | N | WebGL2 only. three's WebGPURenderer would need every `onBeforeCompile` patch rewritten in TSL. |
| KTX2 | N | No Basis encoder available (see ASSET_PIPELINE). |
| Meshopt / Draco | V (meshopt) | All GLBs. Draco is not used. |
| Contact shadows | N | SSAO provides contact darkening on HIGH and above. |
| CSM | N | One shadow camera snapped to the player. |
| Reflection probes | N | One global PMREM from the sky. No local probes. |
| SSR | N | |
| Lightmaps | N | |
| Irradiance | V | PMREM diffuse irradiance from the live sky (global). |
| Volumetric fog | P | Distance fog that follows the weather, plus the volumetric-light in-scatter. No height fog volume. |
| Atmospheric scattering | V | Analytic Preetham sky. |
| Anti-aliasing | P | SMAA on MEDIUM and above; none on LOW. The composer runs with `multisampling={0}`, so no preset uses MSAA, and there is no TAA. |
| Selective bloom | P | The HDR threshold of 1.0 means only emissive and specular highlights bloom. There is no per-layer selection. |
| Auto exposure | N | Exposure follows a time-of-day and weather curve, not scene luminance. |
| Hardware ray tracing, full GI, fluid simulation | N | Not implemented and not claimed. |

## Startup: shader compile

`ShaderWarmup` runs in this order:

1. Pauses the frame loop from a layout effect and clears R3F's pending frames.
2. Waits for texture decodes. `ImageBitmapLoader` decodes off the main thread.
3. Pre-uploads textures in batches of four, yielding between batches.
4. Calls `compileSafely(gl, scene, camera)` (`src/engine/rendering/compileSafely.ts`), which issues every program at once and, with `KHR_parallel_shader_compile`, lets the driver build them on its own threads. When the composer is active it compiles against a HalfFloat target, because the program key depends on the output colour space.
5. Resumes the loop and sets `performanceRuntime.shadersReady`.

A 25 s safety timeout resumes rendering if the compile promise never
settles. Streamed regions compile their own programs before they appear.

Both paths use `compileSafely` instead of three's `compileAsync`. three's
poll reads `currentProgram.isReady()` of every material; when the player
walks away from an interior before its shaders are ready, the materials
are disposed, that read throws from a timer and the promise never
settles. The compile counter then stayed raised, holding the resolution
governor for the rest of the session (G23 in
`docs/audit/ALL_BUGS_AND_ROOT_CAUSES.md`). `compileSafely` counts a
material whose program is gone as done, and a streamed region cancels its
wait when it unmounts.
`DynamicResolution` and the `QualityGovernor` hold while anything is
compiling.
