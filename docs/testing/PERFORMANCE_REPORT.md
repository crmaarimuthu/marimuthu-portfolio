# Performance report

The only test machine was a laptop with an **Intel UHD Graphics 620**
(ANGLE/D3D11) running Chrome at a 1600×900 viewport. No discrete GPU and no
mobile device were available, so **HIGH and ULTRA have not been measured on
suitable hardware.**

## Tools (all in `tools/`)

| Tool | What it measures |
|---|---|
| `world-capture.mjs` | Draw calls and triangles per frame (wraps the WebGL2 draw calls), rAF frame times, `renderer.info`, startup timing, screenshots |
| `world-profile.mjs` | CDP CPU sampling profile: top self-time functions |
| `world-cost.mjs` | Frame-time change when one layer or effect is switched off, interleaved on/off/on, vsync off |
| `__WORLD_DEBUG__.state().performance` | In-app FPS, render scale, shader warm-up time, current preset |

## 1. Baseline vs. now

| | Baseline HIGH (auto) | Baseline LOW | **Now LOW (auto on this GPU)** | Now MEDIUM (forced) |
|---|---|---|---|---|
| Draw calls / frame (median) | 734 | 115 | 259 on foot / 94 driving | 412 / 329 |
| Triangles / frame | ~702k | ~80k | ~146k / ~101k | ~525k / ~494k |
| FPS (headed, vsync on) | 6.3 | 10 | 39 on foot, 45 driving; in-app 57 at 68% render scale | 7–15 at 65% render scale |
| Console errors | 2 (404 texture) | 2 | 0 | 0 |

LOW now draws more than the baseline LOW (terrain, ocean, procedural trees,
facades) and still runs about 4× faster. The main reason is the removal of
the ~19 always-present point lights (§3).

**Measurement caveats**

- The two columns use different methods. The baseline FPS comes from
  `world-profile.mjs`'s 3 s rAF count; the current numbers come from
  `world-capture.mjs` frame statistics. Both ran headed in the same Chrome
  on the same machine.
- Sustained rates are lower than these figures (§4).

## 2. Startup

Measured with a rAF long-frame probe and CPU profiles:

| Stage | Before fixes | After fixes |
|---|---|---|
| Shader programs (MEDIUM) | 76 | 38 |
| Main-thread stall after the first frame | 11–13 s (programs recompiled for the composer's render target) | none |
| Stall while the world mounts | ~9.5 s | ~8–9 s (GPU process compiling HLSL; main thread blocked in sync GL calls) |
| CPU time building the terrain mesh | 6.6 s | ~0.7 s |
| `compileAsync` warm-up | n/a | 4.5–7.5 s |
| Time to playable (LOW, latest capture) | n/a | 12.9 s (2.9 s load + compile) |

What changed:

1. **One shader program per surface type.** Material tuning (tile size,
   macro variation, puddles, roughness bias, facade window grid) moved from
   GLSL constants into uniforms (`materialLibrary.ts`,
   `ProceduralBuildings.tsx`).
2. **`ShaderWarmup`** stops the render loop and runs `compileAsync` before
   the first frame. With post-processing on, it compiles against a
   HalfFloat render target, because programs are keyed on the output colour
   space. Compiling for the canvas made every program compile a second
   time.
3. **Initial IBL bake moved to an effect**, so materials compile with the
   final environment-map defines.
4. `renderer.debug.checkShaderErrors = false` in production. The CPU
   profile showed `WebGLProgram` error checks forcing synchronous link
   waits (22.5 s self time).
5. Terrain slope comes from grid neighbours instead of 4 extra noise
   evaluations per vertex.

**Remaining limitation:** about 8 s of mount-time blocking on this iGPU is
ANGLE/D3D11 shader compilation. Reducing it further means fewer or simpler
shaders (for example, skipping the cloud dome on LOW) or HLSL program
caching across visits, which browsers do on their own after the first
visit.

## 3. GPU cost findings

- **Point lights:** replaced by `LightPool`. A fixed set of 0 (LOW), 2, 4 or
  6 real lights is re-targeted to the nearest emitters. Lamp heads,
  windows, signs and vehicle lamps are emissive surfaces instead of lights.
- **Draw order / early-Z:** three.js sorts opaque objects front-to-back by
  their origin. The sky box and the 2.8 km terrain both sit at the origin,
  so they were drawn **first** and every pixel paid for their shaders
  before roads and buildings covered them. Giving them `renderOrder` 1000
  (sky) and 900 (terrain) cut the sky's cost at the spawn view from about
  23 ms to about 3 ms (`world-cost.mjs`, vsync on, single run, so treat as
  indicative).
- **Instancing:** buildings are one draw call per facade style, plus roofs
  and rooftop units. Road markings, street-lamp parts and trees (per
  species and LOD) are each one instanced draw. Roads and sidewalks are
  merged meshes.
- **Per-technique costs could not be measured reliably on this laptop.**
  Even with interleaved on/off/on windows and vsync off, consecutive 2.5 s
  windows of the same configuration varied between about 49 and 209 ms.
  `docs/testing/perf/cost-MEDIUM.json` keeps the raw numbers but **they
  should not be quoted as costs**. Run `QUALITY=HIGH HEADED=1 node
  tools/world-cost.mjs` on a desktop GPU to get usable per-technique
  figures.

## 4. Sustained performance (thermal and power limits)

Three-minute runs of the unchanged scene, dynamic resolution off, DPR 1:

| Preset | Mean frame time over the run (5 s windows) |
|---|---|
| MEDIUM | 52 → 70 → 93 → 76 → 81 → 83 → 138 → 112 → 120 ms |
| LOW | 27 → 38 → 26 → 49 → 64 → 30 → 35 → 61 → 47 ms |

GPU resources stayed flat: textures 89→94, programs constant; geometries
grew 365→536 and then plateaued as pedestrians and traffic spawned. The JS
heap did not grow. So the slowdown is **not a leak**. It fits the laptop
leaving its turbo power budget after about 30 s.

**Consequence:** pre-Xe Intel HD/UHD now defaults to **LOW**
(`gpuQualityCeiling`, unit-tested). On LOW, dynamic resolution
(`DynamicResolution.tsx`, target 30 FPS) holds about 45–57 FPS at a 68–72%
render scale in the latest capture. MEDIUM on this GPU stays at 7–15 FPS
even at the minimum render scale, and the one-step automatic fallback
moves an auto-selected MEDIUM to LOW after the warm-up.

## 5. Quality presets (what each one enables)

| | LOW | MEDIUM | HIGH | ULTRA |
|---|---|---|---|---|
| Post-processing composer | off (renderer ACES) | on | on | on |
| AO (N8AO) | off | off | half resolution | full |
| Shadows / map size | off | 1024 | 2048 | 4096 |
| Real point lights (LightPool) | 0 | 2 | 4 | 6 |
| Ocean | flat | Gerstner (140×90 grid) | Gerstner (240×160) + full | same |
| Cloud dome octaves / light steps | stars + gradient only | 3 / 0 | 4 / 2 | 5 / 4 |
| Vegetation density / near-LOD distance | 0.35 / 60 m | 0.65 / 85 m | 1.0 / 120 m | 1.4 / 120 m |
| Terrain grid | 128² | 192² | 256² | 256² |
| Min render scale (dynamic resolution) | 0.6 | 0.65 | 0.75 | 0.85 |

## 6. Not done

- Chunk or zone streaming. The whole world is one scene; vegetation LOD and
  instancing are the only distance-based systems.
- KTX2/Basis texture compression and Draco/meshopt geometry compression.
- GPU timer queries (`EXT_disjoint_timer_query_webgl2`), which would give
  per-pass GPU times without frame-rate noise.
- Long-duration (30 min+) soak test; the longest run was 3 minutes.
- Measurements on any GPU other than the UHD 620.
