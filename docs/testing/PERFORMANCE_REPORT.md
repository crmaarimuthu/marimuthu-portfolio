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

### Current build (v3, final capture of this pass)

| | First hand-off LOW (`upgraded`) | **Now LOW (auto, `v3`)** | Now MEDIUM (forced, `v3-medium`) |
|---|---|---|---|
| FPS on foot / driving | 43.5 / 48.9 | 35.3 / 34.6 | 12.4 / 10.7 |
| In-app FPS at the end (render scale) | 57.7 (0.76) | 38.2 (0.72) | 9.7 (0.65) |
| Draw calls on foot / driving | 259 / 92 | 223 / 66 | 502 / 182 |
| Triangles on foot / driving | 146k / 99k | 215k / 212k | 1.16M / 1.10M |
| Shader programs | 44 | 35 | 50 |
| Ready (load + warm-up) | 18.2 s | 12.7 s | 24.5 s |

LOW lost about a fifth of its frame rate against the first hand-off. The
cause is content added since then:

- realistic cars
- 3 IDM traffic cars and pedestrians with mocap blending
- streamed interiors
- audio

Dynamic resolution still holds LOW above its 30 FPS target.

On LOW the realistic cars draw only their 28k-triangle far mesh. Before
that change the 79k mid mesh in front of the chase camera put 263k
triangles in the driving frame, at 32 FPS.

### Baseline comparison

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

### Startup after the warm-up rework (`fbcba50`, `63af80e`)

A/B test, 4 runs each (`docs/testing/perf/startup-ab-2026-12-31.json`):

| | Before | After |
|---|---|---|
| Longest main-thread freeze | 4.8–5.0 s | 1.7–2.0 s |
| Total blocking time | 9.4–12.3 s | 5.0–6.0 s |
| `texSubImage2D` time | 3.2 s | 0.3 s |

What changed:

- `ShaderWarmup` really pauses the first frame now. R3F rendered while
  `internal.frames > 0` even with `frameloop="never"`.
- Textures decode off the main thread with `ImageBitmapLoader` and upload
  in batches of four.
- `shadows="percentage"` stops R3F resetting the shadow-map type on every
  Canvas re-render. That reset had made each lit program compile in a
  second variant:
  - MEDIUM: 78 → 50 programs
  - HIGH: 90–102 → 63 programs

Time to playable is still bound by the GPU compile: 12–16 s on LOW and
about 21–25 s on MEDIUM on this laptop.

Streamed interiors compile asynchronously when they first load: 1.7 s on
MEDIUM and 11.7 s on HIGH. The frame keeps running throughout.

### Adaptive quality

`QualityGovernor` (`engine/performance/qualityGovernor.ts`, 7 unit tests)
sits on top of dynamic resolution:

- **Down**: it steps the preset down after 6 s at minimum render scale
  with frames over 45 ms.
- **Up**: it steps up after 20 s under 0.6× the frame budget at native
  resolution.
- **Limits**:
  - never more than one tier above the detected tier
  - never back into a tier it had to leave
  - an 8 s settle after each change
  - a hold while anything is compiling

The menu's "AUTO · <level>" choice hands control back to it after a
manual pick. No browser run lasted long enough to show a governor step.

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
- **Per-technique costs, measured** with `world-cost.mjs`: interleaved
  on/off/on rounds, vsync off, dynamic resolution off, 1600×900, at the
  spawn view. Each figure is the median of three rounds; a positive number
  means the technique is slower with it on. Raw data:
  `docs/testing/perf/cost-MEDIUM.json` and `cost-HIGH.json`.

  | Technique | MEDIUM (all on ≈ 46–90 ms) | HIGH (all on ≈ 186–204 ms) |
  |---|---|---|
  | Shadow-map updates | +43 | +76 |
  | Ambient occlusion (N8AO) | off on MEDIUM (+0.7 = noise) | +96 |
  | Volumetric light | HIGH only (−14 = noise) | +51 |
  | Planar water reflection | HIGH only (+2) | +41 |
  | PCSS | HIGH only (+4) | +38 |
  | Facades (layer off) | −16 (noise) | +59 |
  | Vegetation (layer off) | +23 | +57 |
  | Ray-marched clouds | HIGH only (+7) | −37 (see below) |
  | Cloud dome (2.5D) | +42 | −12 |
  | Ocean | +21 | +11 |
  | Bloom | +1 | +11 |
  | Edge bevel | +5 | +9 |
  | Surf flow map | +8 | −14 |
  | GPU particles | +6 | −8 |

  **How to read this.** The noise floor is large:

  - On MEDIUM, techniques that are disabled on MEDIUM (volumetric light,
    PCSS, ray-marched clouds) still "cost" between −14 and +8 ms.
  - On HIGH, the largest negative reading is −37 ms.
  - The MEDIUM all-on frame drifted from 46 to 90 ms during the run
    (thermal, §4).

  So only differences well above about 40 ms on HIGH are meaningful:
  AO, shadows, facades, vegetation, volumetric light, the mirror pass and
  PCSS.

  The spawn view shows little sky, so the ray-marched clouds hardly
  register there. A sky-facing HIGH view (`clouds-marched.jpg`) went from
  5.5 to about 1.7 FPS with them on.

  For trustworthy per-technique costs, run
  `QUALITY=HIGH node tools/world-cost.mjs` on a desktop GPU, ideally with
  GPU timer queries (§6).
- **Earlier attempt (first hand-off):** consecutive 2.5 s windows of the
  same configuration varied between about 49 and 209 ms, and those numbers
  were not quoted.

### Third pass (PR #16 follow-up)

All numbers are from the production build on the Intel UHD 620. A
Chrome tab the user had open used up to 3.4 CPU cores during part of the
session, so absolute FPS numbers vary more than usual; every comparison
below was measured within one session.

**Startup (time to `shadersReady`, LOW, 3 clean runs each)**

| | Warm-up | Time to playable |
|---|---|---|
| Before (`b1359d7`, textures then compile) | 5.0–6.0 s | 9.0–11.1 s |
| After (`05e86d8`, compile issued first, uploads overlap it) | 3.1–3.7 s | **8.0–9.0 s** |

MEDIUM: 13.3 s in a clean run (v4 capture: 19.4 s), 14.1–23.0 s in the
browser suite. LOW showed no program compiled after ready (52 → 52, worst
frame 33 ms). MEDIUM compiled about 4 more programs in the first frames
(250–430 ms hitch); not yet attributed.

**Interior regressions found and fixed (LOW, cafe at night, one probe)**

| Change | FPS |
|---|---|
| New interiors, first build | 21.7 (whole building hidden: 47.0; pendants hidden: 27.6) |
| Transmission glass replaced by alpha-blended glass | 35.3 |

The wall clock and the cafe pendants used `KHR_materials_transmission`,
which makes three.js render the opaque scene a second time into a
transmission target on every frame one of them is visible.

Room models also loaded as a Suspense waterfall (each `useGLTF` suspends
in turn): the home's furniture took 6 s on localhost and over 30 s under
CPU load. Parallel preloading brings it to 4 s.

**Interior views** (`v5-interiors/shots.json`): LOW 33.9–40.3 FPS in seven
of eight views; cafe at night 27.8 right after the time change. MEDIUM
11–16 FPS, the same range as the street on MEDIUM on this laptop.
A later LOW capture with the night fill fallback in the final build
(`v5-interiors/low-fill-night.json`) measured cafe at night 21.6–22.5 FPS
and home at night 37.0. The same view measured 35.3 in the probe above, so
night-time cafe performance on LOW varies between runs and is below 30 in
this one. It is not explained yet.

**Sustained LOW frame rate**

| Where | FPS |
|---|---|
| Spawn, idle (browser suite, 3 runs) | 45.9–48.6 |
| Driving (browser suite) | 45.0–50.7 |
| 16 s after a teleport to (−20, −80), 2 probes | 37.9, 39.2 (render scale 1) |
| Same spot, first 8 s after the teleport | 19–22, **and 19–24 in the pre-session build `96d322b`** |
| End of the full browser run, 14 s settle | 18.7–20.8 (render scale 0.6) |

The slow phase after a teleport is pre-existing. The end-of-run figure
fails the new "LOW sustains 30+ FPS once settled" check and is not
explained yet. It fits the power-budget drop described in §4 below, but
that was not measured for this run.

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

- Chunked streaming of the city itself. Only the interiors and props
  stream (see WORLD_ARCHITECTURE).
- KTX2/Basis texture compression. Meshopt and WebP are done.
- GPU timer queries (`EXT_disjoint_timer_query_webgl2`), which would give
  per-pass GPU times without frame-rate noise.
- A long-duration (30 min+) soak test. The longest run was 3 minutes.
- Measurements on any GPU other than the UHD 620.
