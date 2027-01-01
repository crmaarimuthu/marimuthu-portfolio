# Implementation status

## Status values

- **Implemented and verified** (V): it works, and executed evidence shows it.
- **Implemented but not verified** (I): the code exists, but no test or screenshot shows it working.
- **Partially implemented** (P)
- **Blocked** (B)
- **Not implemented** (N)

## Evidence keys

- **U** = unit test, run with `npm run test`. The suite is 473 tests in 60 files, all passing.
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
| C crouch | V | U (crouch speed 1.1 m/s), B (crouch idle and crouch walk mocap drive the avatar) |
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
| Motion-capture clips | V | Renderpeople idle and walk, plus CMU Graphics Lab captures retargeted by `tools/retarget-mocap.mjs`: run (16_35), jump (16_01), crouch walk (77_29), crouch idle (77_34). U (`mocapClips.test.ts`: unit quaternions, closed loops, in-place motion, speeds, jump order; `locomotionBlend.test.ts`), B (each clip reaches weight 1 in its gait, jump through air → landed), S (`v5/12…16-anim-*.jpg`). |
| Idle, walk, run, sprint, crouch, jump, fall states | P | Idle, walk, run, crouch idle, crouch walk and jump have their own clips (B). Sprint plays the run clip faster; falling off a ledge holds the jump pose; there is no separate fall or landing-roll clip. |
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
| Realistic licensed car | V | Khronos CarConcept (CC-BY 4.0), badges removed, three LODs, merged by material, steerable wheel pivots. S (`assets-car-*.jpg`), B ("13 LOD cars in the scene"). |
| Other vehicle types | V | vinish.dev models (CC BY 4.0) for the taxi, police car, SUV, van, box delivery truck, pickup, sedan and motorcycle, prepared by `tools/prepare-vehicle-models.mjs` (close mesh 34–59k triangles, far mesh 5–17k; LOW draws the far mesh only). No Kenney vehicle remains. B ("all vehicle types use realistic models"), S (`v5-vehicles/`). Plates and dials are generic; liveries are the authors' own. |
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
| Interiors | V | Office (pre-existing), plus the home, cafe and studio: Poly Haven CC0 PBR finishes (plaster walls and ceilings, oak boards, brick pavers, sealed screed, skirting and window boards), a ceiling with light fittings (pendants, industrial pendants over every cafe table, LED panels), and 33 Poly Haven CC0 models (11 new: bookshelf, drawer cabinet, lounge chair, dining chairs, side and round tables, wall clocks, desk lamps, pendants, a picture frame). Furniture footprints are collision boxes. U (`walkableLayout.test.ts`), B ("interior shell and furniture mounted"), S (`v5-interiors/` before/after on MEDIUM and LOW). |
| Interior lighting | V | Pooled light emitters sit at the visible fittings (MEDIUM and up). On LOW, which has no pooled lights, the hemisphere light turns into warm room light indoors after dark; only uniforms change, so no shader recompiles (S `after-low-fill-*-night.jpg`; earlier `after-low-cafe-night.jpg` shows the black room before the fallback). The fill light is ambient, so it casts no pools of light; the LOW cafe at night ran at 21.6–22.5 FPS in the final capture. |
| Accessible houses | V | Step-free entrance (the approach is flush with the floor slab), a 3.6 m doorway, a stainless threshold plate, a high-contrast strip at the door line and glazing manifestation bands at 0.95 m and 1.5 m. U: a 0.9 m route from the door to the middle of each room and a 1.5 m turning square inside the door are clear of furniture. Not audited against a specific building code. |
| Portfolio exhibits from real data | V (pre-existing) | Content files are unchanged. The "TODO_USER_INPUT" placeholder is never shown in the world (U). |
| Streaming | P | Interiors stream as two regions per property: the shell (finishes, ceiling, no downloads) at 50 m and the furniture at 45 m, each compiled before it appears. A room's models download in parallel (a Suspense waterfall had made the home's 18 models arrive one by one: 6 s, or 30+ s under CPU load; now 4 s). U, B. **City chunk streaming is not done**: the city blocks, terrain and traffic always stay mounted. |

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
- auto exposure (a time-of-day exposure curve is used)
- hardware ray tracing, full GI and fluid simulation

None of these is claimed.

## Performance

| Item | Status | Evidence / note |
|---|---|---|
| Presets LOW to ULTRA, plus auto | V | U, M |
| GPU-aware auto preset | V | U, M (UHD 620 → LOW) |
| Adaptive quality governor | V | U (7 tests: down after 6 s of slow frames at minimum scale, up after 20 s of headroom, never above detected + 1, never back into a failed tier, holds while compiling). There is an "AUTO" choice in the menu. In the browser, the steps were not observed over a long session. |
| Dynamic resolution | V | M |
| Sustained 30+ FPS on LOW | P | Met at spawn (idle 45.9–48.6 FPS), while driving (45.0–50.7), in the interiors (33.9–40.3 in `v5-interiors`) and 16 s after a teleport (37.9–39.2). **Not met** by the browser suite's new "settled" measurement at the end of a full scripted run: 18.7–20.8 FPS at render scale 0.6 (B fails). Every teleport is followed by 8–10 s of slow frames, the same in the pre-session build `96d322b`; the end-of-run gap is not explained yet (laptop throttling during the 4-minute run is suspected, not shown). |
| Instancing, vegetation LOD | V | M |
| Shader loading | V | Off-thread texture decode, batched uploads and `compileAsync` (M: longest freeze 4.8–5.0 s → 1.7–2.0 s). Each lit shader is no longer compiled twice (MEDIUM 78 → 50 programs). Programs are now issued before the texture uploads so the driver compiles them in parallel (LOW warm-up 5.0–6.0 s → 3.1–3.7 s). B ("shaders compiled before play"). |
| Mount compile time | P | Time to playable on LOW: 8.0–9.0 s in three clean runs, 9.9–11.8 s inside the browser suite (M). MEDIUM 13.3–23 s. The under-10 s goal is met on LOW in clean runs only. MEDIUM still compiles about 4 programs after ready (a 250–430 ms first-frame hitch, not yet attributed). |
| Transmission glass | V (fallback) | Prop glass with `KHR_materials_transmission` (wall clock, pendants) made three.js render the scene a second time every frame; props now use alpha-blended glass (U `propMaterials.test.ts`; M: cafe at night on LOW 21.7 → 35.3 FPS). |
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
| Traffic impatience | V | A car held up by the player for 2.5 s honks, then every 6 s while still blocked; pedestrians and queues never cause a honk. U (honk timing, no honk for a pedestrian). Not yet observed in a browser run (needs a car to queue behind the player). |
| Traffic: lane changes, overtaking, despawn ring | N | |
| Pedestrians: sidewalk graph, zebra crossings, gap acceptance, avoidance | V | U (16 walkers for 4 minutes, kerb wait, step aside for the player) |
| Pedestrian reactions | P | Closest-approach prediction for every vehicle over 1.8 s: on a crossing the walker hurries to the far kerb, on a pavement it side-steps away from the car's path and hesitates; horns startle walkers in range. U (threat prediction, side-step, hurry across, startle), B ("a horn startles nearby pedestrians"). No hit reaction or ragdoll. |
| Procedural audio: engine, tyres, wind, rain, city, traffic, footsteps, horns; volume and mute | V | U (audioMix, horn falloff), B ("audio starts after a user gesture", "H sounds the horn while driving"), `tools/world-audio-check.mjs`. The H binding had existed with nothing listening to it. |

## Process

| Item | Status | Evidence / note |
|---|---|---|
| Branch, logical commits, no force-push, no merge | V | git log |
| Notion reference page | B | The fetch returned only the JavaScript shell (see the audit) |
| Asset licences | V | `assets/ASSET_LICENSES.md`, plus the in-game Credits tab |
| Long-duration test | P | Only 3-minute drift runs (M). No hour-long soak. |
| CI browser smoke | I | `tools/city-browser-smoke.mjs` exists, but was not run in CI |
