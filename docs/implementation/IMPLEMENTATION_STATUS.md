# Implementation status

## Status values

- **Implemented and verified** (V): it works, and executed evidence shows it.
- **Implemented but not verified** (I): the code exists, but no test or screenshot shows it working.
- **Partially implemented** (P)
- **Blocked** (B)
- **Not implemented** (N)

## Evidence keys

- **U** = unit test, run with `npm run test`. The suite is 440 tests in 56 files, all passing.
- **B** = browser check, run with `npm run test:world` against the production build (see TEST_REPORT §3).
- **S** = screenshot in `docs/testing/screenshots/`, reviewed by eye (see VISUAL_COMPARISON).
- **M** = measured in PERFORMANCE_REPORT.

All verification ran on one laptop: Intel UHD 620, Chrome, Windows 11.
HIGH and ULTRA were only seen at 2–6 FPS on that machine, which is enough
for screenshots but not for performance claims.

The per-technique status of the 38 requested graphics techniques is in
`docs/architecture/RENDERING_PIPELINE.md` ("The 38 requested techniques"):
31 V, 5 P, 1 I and 1 N.

## Controls and input

| Item | Status | Evidence / note |
|---|---|---|
| W/S/A/D camera-relative, correct directions | V | U (playerMovement), B (alignment 1.000 for each key, on LOW and on MEDIUM) |
| Diagonal normalisation | V | U |
| No stuck keys (blur, visibility, auto-repeat) | V | U (auto-repeat, `reset`, pad disconnect). The blur and visibility listeners are checked by reading the code. |
| Keys ignored in text fields | I | Code in `useKeyboardInput.ts`. `/city` has no text field to test against. |
| Shift sprint, Alt walk | V | U |
| Space jump / handbrake | V | U, B (the handbrake stops the car in 1.7–4.0 s from about 16 m/s) |
| C crouch | V | U (crouch speed). No crouch animation clip. |
| E interact, enter/exit vehicle | V | B (vehicle entered, then exited with E for the systems scenario) |
| F context action | I | Pre-existing sit/stand. Not exercised in the browser. |
| V camera cycle | V | U (store cycle). The camera poses are not checked in the browser. |
| M map, Esc pause | V | B |
| Configurable controls | V | U (rebind, sanitise; one bug found and fixed), S (pause menu) |
| Mobile joystick | V (pre-existing) | U (joystickMath). Not tested on a device. |
| Gamepad | V | U (7 tests with a fake standard pad). No physical pad tested. |

## Character, animation and cameras

| Item | Status | Evidence / note |
|---|---|---|
| Motion-capture clips | P | Renderpeople idle and walk captures, retargeted onto one shared skeleton, so every person blends idle → walk (S). There are no run, sprint, crouch or jump captures; run and sprint time-scale the walk. |
| Idle, walk, run, sprint, crouch, jump, fall states | P | Speeds and states in U. Clip coverage as above. |
| Step-up, slide along walls | V | U |
| Stairs, climbing, swimming, IK, ragdoll | N | |
| Third person (zoom, collision) | V | U (cameraCollision), S |
| First person | I | |
| Vehicle chase / far / hood | P | The chase camera appears in S; the other two do not. |
| Cinematic idle camera | I | |
| Free orbit / photo mode | N | |

## Vehicles

| Item | Status | Evidence / note |
|---|---|---|
| Dynamic bicycle model, gearbox, handbrake | V | U (28), B (steering sign, handbrake) |
| Traction control | V | U (regressions for RWD, FWD and the truck), B. It fixed a spin and loss of steering under full throttle that the browser check had found. |
| Fixed timestep with interpolation | V | U (`fixedStep.test.ts`) |
| Realistic licensed car | V | Khronos CarConcept (CC-BY 4.0), badges removed, three LODs, merged by material, steerable wheel pivots. S (`assets-car-*.jpg`), B ("5 LOD cars in the scene"). |
| Other vehicle types | P | Taxi, SUV, police car, van, trucks and motorcycle are still Kenney low-poly models. Replacing them needs more licensed models, each prepared like the CarConcept; that was not done. |
| Motorcycle lean | V | U |
| Suspension | P | Visual pitch and roll only, no springs |
| Damage, fuel, radio | N | |

## World

| Item | Status | Evidence / note |
|---|---|---|
| Procedural buildings with windows, storefronts, night lights | V | S |
| Edge bevel and wear on facades | P | A shading bevel only, not bevelled geometry (`bevel-on/off.jpg`; subtle) |
| Roads, kerbs, markings, street lamps | V | U, S |
| Terrain, hills, beach | V | U, S |
| Ocean (Gerstner, foam, depth colour, planar mirror) | V | S (`ocean-refl-on/off.jpg`, shore shots) |
| Vegetation (3 species, near/far LOD, far cull) | V | U, S |
| Districts | P | Downtown grid, a walkable beach-front district (home, cafe, studio), the beach and a forest ring. There are no further districts with their own content. |
| Interiors | V | Office (pre-existing), plus the home, cafe and studio furnished with 22 Poly Haven CC0 models. S (`interior-*.jpg`), B (stream in and out). |
| Accessible houses | V | The three walkable properties can be entered on foot (S). |
| Portfolio exhibits from real data | V (pre-existing) | Content files are unchanged. The "TODO_USER_INPUT" placeholder is never shown in the world (U). |
| Streaming | P | Interiors and props stream by distance and compile before they appear (U, B). The city blocks, terrain and traffic always stay mounted. |

## Environment

| Item | Status | Evidence / note |
|---|---|---|
| Day/night with solar path | V | U (solar, sky irradiance scale), S |
| Weather: clear, overcast, rain, fog | V | S |
| Wet roads and puddles | V | S (`rain-puddles.jpg` on HIGH shows wet, reflective roads) |
| Clouds | V | 2.5D dome on LOW and MEDIUM; a ray-marched cumulus slab on HIGH and above (S) |

## Rendering

See `docs/architecture/RENDERING_PIPELINE.md` for the 38-technique matrix
and the pipeline items.

Not implemented:

- FFT ocean
- WebGPU
- KTX2
- CSM
- SSR
- local reflection probes
- lightmaps
- contact shadows
- auto exposure
- hardware ray tracing, full GI and fluid simulation

None of these is claimed.

## Performance

| Item | Status | Evidence / note |
|---|---|---|
| Presets LOW to ULTRA, plus auto | V | U, M |
| GPU-aware auto preset | V | U, M (UHD 620 → LOW) |
| Adaptive quality governor | V | U (7 tests: down after 6 s of slow frames at minimum scale, up after 20 s of headroom, never above detected + 1, never back into a failed tier, holds while compiling). There is an "AUTO" choice in the menu. In the browser, the steps were not observed over a long session. |
| Dynamic resolution | V | M |
| Instancing, vegetation LOD | V | M |
| Shader loading | V | Off-thread texture decode, batched uploads and `compileAsync` (M: longest freeze 4.8–5.0 s → 1.7–2.0 s). Each lit shader is no longer compiled twice (MEDIUM 78 → 50 programs). B ("shaders compiled before play"). |
| Mount compile time | P | Time to playable is still 12–21 s on the UHD 620, bound by the GPU compile. |
| Asset compression | P | meshopt plus WebP on every GLB (`public/models` 37 → 14 MB). KTX2 is not done. |
| Per-technique cost | P | Measured with `world-cost.mjs` at MEDIUM and HIGH (M), but noise on this laptop is ±15 ms or more, so the numbers are indicative only. |
| Object pooling | V | GPU particle ring buffer, LightPool. Traffic and pedestrians are fixed pools. |

## HUD and UI

| Item | Status | Evidence / note |
|---|---|---|
| Minimap, map, waypoints | V | B, S |
| Speedometer | V | S |
| FPS counter | I | The setting exists; no screenshot |
| Pause and settings menu (graphics toggles, AUTO quality, audio, credits) | V | B, S |
| Compass | P | Heading caption on the minimap; no compass strip |
| Loading screen | V (pre-existing) | |
| Accessible conventional portfolio | V (pre-existing) | The `/` page plus the no-WebGL fallback |

## AI and audio

| Item | Status | Evidence / note |
|---|---|---|
| Traffic: lane graph, IDM following, signals, intersection reservations, yielding to people and the player | V | U (12 cars for 5 minutes with no overlap or gridlock, pedestrian yield, red light), B ("traffic is moving") |
| Traffic: lane changes, overtaking, despawn ring | N | |
| Pedestrians: sidewalk graph, zebra crossings, gap acceptance, avoidance | V | U (16 walkers for 4 minutes, kerb wait, step aside for the player) |
| Pedestrian reactions (hit, flee) | N | |
| Procedural audio: engine, tyres, wind, rain, city, traffic, footsteps; volume and mute | V | U (audioMix, 6 tests), B ("audio starts after a user gesture"), `tools/world-audio-check.mjs` |

## Process

| Item | Status | Evidence / note |
|---|---|---|
| Branch, logical commits, no force-push, no merge | V | git log |
| Notion reference page | B | The fetch returned only the JavaScript shell (see the audit) |
| Asset licences | V | `assets/ASSET_LICENSES.md`, plus the in-game Credits tab |
| Long-duration test | P | Only 3-minute drift runs (M). No hour-long soak. |
| CI browser smoke | I | `tools/city-browser-smoke.mjs` exists, but was not run in CI |
