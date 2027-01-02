# Test report

Only results that were actually executed are listed. Machine: Windows 11,
Node 24, Chrome, Intel UHD 620. Branch `feature/aaa-open-world-portfolio-v2`.

## 1. Quality gate

Final run, on the PR head, after the last code change:

| Command | Result |
|---|---|
| `npm run lint` | pass (0 errors, 0 warnings) |
| `npm run typecheck` | pass |
| `npm run test` (Vitest) | **473 / 473 pass, 60 files** (third pass). The second pass had 440 / 56, the first hand-off 392 / 47 and the baseline 318. |
| `npm run build` | pass; `/` and `/city` static |

## 2. Unit tests added or rewritten

| Suite | Tests | Covers |
|---|---|---|
| `src/player/playerMovement.test.ts` | 30 | Camera basis (right = −X at yaw 0, right = forward × up). W/A/S/D at six camera yaws, all 8 directions, the 180° orbit case. Acceleration and deceleration. Same distance at 30/60/144 Hz (within 3%). Normalised diagonals. Sprint, walk and crouch speeds. Gait selection. Jump arc, no double jump. Wall slide. 0.12 m kerb climbed, 1.2 m ledge not climbed. Falling 2 m and landing. NaN safety. |
| `src/vehicles/vehiclePhysics.test.ts` | 24 | 0–100 km/h in 4–14 s. Gear changes and rev limiter. Coasting to a stop. Braking. Reverse. Weight transfer. Steering right turns right at three headings; left turns left. Reversing with right steer swings the rear right. Rate-limited steering. Tyre saturation. Lateral g limit. Handbrake drift. Frame-rate independence. Motorcycle lean. Bounce and separating contact. |
| `src/config/quality.test.ts` | +4 | `gpuQualityCeiling`: software renderer and UHD 620 → LOW, Iris Xe → MEDIUM, GTX 1060 → HIGH, RTX 3080 → ULTRA. The GPU ceiling only ever lowers the CPU/memory choice. |
| `src/engine/input/InputManager.test.ts` | (kept) | Existing behaviour stays compatible with the rewritten manager. |

| `src/engine/input/keyBindings.test.ts` | 10 (new) | Default keys for every mandated action. No key bound twice. `rebind` moves a key, never leaves an action unbound, and does not mutate its input. Unique keys after chained rebinds. `sanitizeBindings`. `keyLabel`. **Found a real bug:** rebinding Jump to E left Interact with no key at all. Fixed: the stolen action swaps to the old key. |
| `src/engine/input/gamepad.test.ts` | 7 (new) | Fake standard pad. Stick up = forward, right = right. Deadzone. Keyboard + stick stays normalised. Buttons are one-shot per press. Triggers map to analogue throttle and brake. Everything releases on disconnect. |
| `src/world/worldLayout.test.ts` | 12 (new) | Terrain: plateau flat, hills finite, beach slopes under water, kerb height. Vegetation: deterministic, density thins it, no forest or palm tree on a road, in a building or in the sea, trees sit on the terrain. Road markings: present, only on roads, no centre dashes in intersections. Solar day and night. |
| `src/state/useGameStore.test.ts` | 4 (new) | V camera cycle on foot and in a vehicle, pause and map mutually exclusive, waypoint set and clear. |
| `src/engine/core/fixedStep.test.ts` | 5 (new) | Same step count at 30/60/144 FPS, fixed `h`, catch-up capped at 8 steps, bad `dt` ignored, shortest-arc angle lerp. |

Added since the first hand-off:

| Suite | Tests | Covers |
|---|---|---|
| `src/vehicles/vehiclePhysics.test.ts` | 28 (+4) | Traction control: W, then W+D, then W+A for the RWD sports car, the FWD sedan and the truck. Each must turn right, not spin, and turn back left. The handbrake must still break the rear loose. |
| `src/world/city/trafficAI.test.ts` | 10 | Lanes on asphalt, the right-hand rule, no U-turns, turn classes, conflicts, IDM free-road and braking, 12 cars for 5 minutes with no overlap or gridlock, yielding to a pedestrian, waiting at red. |
| `src/world/city/pedestrianAI.test.ts` | 5 | Sidewalk and zebra placement, a connected graph, 16 walkers for 4 minutes with no interpenetration, kerb wait for a car, stepping aside for the player. |
| `src/engine/audio/audioMix.test.ts` | 6 | The engine is silent on foot and follows rpm and throttle when driving. Tyres squeal only with slip at speed. Rain, wind and city sound are muffled indoors, and the city is quieter at night. Passing traffic is louder close and fast. Footsteps follow walking speed. Master gain honours mute and ducks while paused. |
| `src/engine/performance/qualityGovernor.test.ts` | 7 | Step down and step up with hysteresis, the ceiling, no re-entry into a failed tier, the settle time, holding while compiling. |
| `src/engine/streaming/streaming.test.ts` | 3 | Loads inside the load radius and unloads only past the unload radius. No thrashing on the boundary. Regions without hysteresis are rejected. |
| `src/engine/rendering/pcss.test.ts` | 2 | Finds three r185's hardware-compare PCF function and patches it once. Encodes the penumbra scale above the PCF radius range. |
| `src/world/effects/particlePool.test.ts` | 3 | Counts live particles by birth time and life. Wraps as a ring and never exceeds capacity. Uploads only the written slots. |
| `src/world/environment/solar.test.ts` | 3 | `skyIrradianceScale` leaves mid-afternoon and lower suns unchanged, dims the noon sky IBL by the Preetham sun-radiance ratio, and is monotonic above the reference elevation. |
| `src/characters/avatar/clipRetarget.test.ts` | 4 | Finds the rig prefix from the root bone, renames rotation tracks onto the target rig, scales the hip height and drops root motion, and makes in-place clips. |
| `src/dialogue/DialogueSystem.test.ts` | 14 (+1) | The `TODO_USER_INPUT` sentinel is never shown in dialogue. |

**Still not unit-tested** (code exists): input suspension, `selectEmitters`
(LightPool), `nextRenderScale`, `cameraRig.ts`, `rollWeather`, and the
listener wiring in `useKeyboardInput.ts`.

## 3. Browser regression checks (real production build in Chrome)

Run `npx next start -p 3100`, then `npm run test:world`.
`world-capture.mjs` drives the real page and `world-assert.mjs` checks the
results. Both runs below used the final production build, in headed Chrome
on the UHD 620.

### Auto quality (LOW on this GPU), `screenshots/v3/`

```
PASS  KeyW moves player camera-relative  (moved 2.67 m, alignment 1.000)
PASS  KeyS moves player camera-relative  (moved 2.67 m, alignment 1.000)
PASS  KeyD moves player camera-relative  (moved 2.71 m, alignment 1.000)
PASS  KeyA moves player camera-relative  (moved 2.57 m, alignment 1.000)
PASS  vehicle entered  (my-car)
PASS  steer right turns right  (Δheading -0.358 rad)
PASS  steer left turns left  (Δheading 0.325 rad)
PASS  handbrake stops the car  (speed 0.36 m/s after 2924 ms)
PASS  Esc pauses  ({"paused":true,"menu":true})
PASS  no movement while paused  (0.000 m)
PASS  Esc resumes  (false)
PASS  M opens map and click sets waypoint  ({"x":68.09,"z":34.27,"label":"Waypoint"})
PASS  M closes map  (true)
PASS  audio starts after a user gesture  (state running, master 0.7)
PASS  traffic is moving  (3 cars, mean 1.90 m/s)
PASS  interior streams in near the house  (active [interior:riverside-home] loads 1)
PASS  interior streams out when leaving  (active [])
PASS  realistic licensed car models in the scene  (5 LOD cars)
PASS  PCSS shadow patch installed  (true)
PASS  no console errors  ()
PASS  shaders compiled before play  (warm-up 6554 ms)
SKIP  GPU particles alive (MEDIUM+)  (quality LOW has no particle budget)

21/21 checks passed, 1 skipped for "v3" (auto, ANGLE (Intel, Intel(R) UHD Graphics 620 …, D3D11)).
```

### Forced MEDIUM, `screenshots/v3-medium/`

The MEDIUM run was taken one build earlier. The only change since then
is the LOW-only car LOD, which does not affect MEDIUM.

```
PASS  KeyW moves player camera-relative  (moved 2.53 m, alignment 1.000)
PASS  KeyS moves player camera-relative  (moved 1.38 m, alignment 1.000)
PASS  KeyD moves player camera-relative  (moved 2.00 m, alignment 1.000)
PASS  KeyA moves player camera-relative  (moved 2.06 m, alignment 1.000)
PASS  vehicle entered  (my-car)
PASS  steer right turns right  (Δheading -0.331 rad)
PASS  steer left turns left  (Δheading 0.416 rad)
PASS  handbrake stops the car  (speed 0.00 m/s after 2914 ms)
PASS  Esc pauses  ({"paused":true,"menu":true})
PASS  no movement while paused  (0.000 m)
PASS  Esc resumes  (false)
PASS  M opens map and click sets waypoint  ({"x":68.09,"z":34.27,"label":"Waypoint"})
PASS  M closes map  (true)
PASS  audio starts after a user gesture  (state running, master 0.7)
PASS  traffic is moving  (6 cars, mean 4.83 m/s)
PASS  interior streams in near the house  (active [interior:riverside-home] loads 1)
PASS  interior streams out when leaving  (active [])
PASS  realistic licensed car models in the scene  (6 LOD cars)
PASS  PCSS shadow patch installed  (true)
PASS  GPU particles alive (MEDIUM+)  ({"emitted":1843,"alive":89})
PASS  no console errors  ()
PASS  shaders compiled before play  (warm-up 14387 ms)

22/22 checks passed for "v3-medium" (MEDIUM, ANGLE (Intel, Intel(R) UHD Graphics 620 …, D3D11)).
```

### What the scenarios do

- **Movement**: hold each key and compare the movement with the camera
  basis.
- **Driving**:
  - enter `my-car` through the debug hook
  - move it to open ground at (−20, −80) with `placeDrivenVehicle`
  - wait for streaming compiles to finish
  - hold W, then hold D until the heading moves by more than 0.3 rad
    (at most 3 s), then do the same with A
  - hold Space until the car is below 0.5 m/s (at most 6 s)
- **HUD**: Esc and M, with polling for the expected state (at most 3 s
  each), not fixed delays.
- **Systems**:
  - exit the car with E
  - read the audio context state and the traffic speeds
  - count the realistic `THREE.LOD` cars
  - teleport next to the riverside home and wait for
    `interior:riverside-home` to stream in
  - teleport away and check that it unloads
  - read the rendering stats: PCSS installed, and on MEDIUM and above,
    live particles

### Bugs the browser checks found in this pass

1. **"Steer left turns left" failed.** At full throttle the RWD concept
   car spun (tyre slip 1.0, 1.47 rad in 0.9 s). The cause was the drive
   force using the whole friction circle. Fixed with traction control,
   plus unit regressions.
2. **The same check, later, measured a crash.** The car hit a parked van,
   and on slow frames the wall-clock key holds gave too little simulated
   time. The test now runs on open ground and holds each steer until the
   heading moves.
3. **"M closes map" was intermittent on LOW.** It read the state 400 ms
   after the key press, but LOW frames can take about 500 ms. The check
   now polls.
4. **"GPU particles alive" passed on LOW without any particles.** LOW has
   no particle budget, so the check is now reported as SKIP there and runs
   on MEDIUM.

### Limits of the browser checks

- The vehicle is entered through `enterNearestVehicle`, not by walking up
  and pressing E. Exit uses the real E key.
- Mouse look and pointer lock are not exercised; automation cannot hold a
  pointer lock.
- There were no gamepad, touch or mobile-viewport runs.
- HIGH and ULTRA are covered only by the scripted screenshots in
  `screenshots/v3-techniques/` (VISUAL_COMPARISON), not by the assertion
  suite. At 2–6 FPS the timing-based checks would mostly measure the
  frame rate.
- The Linux CI smoke (`tools/city-browser-smoke.mjs`, SwiftShader) was
  not run.

### Third pass (PR #16 follow-up), `screenshots/v5/` and `screenshots/v5-medium/`

Production build of the PR head, same laptop. The suite now has 34
checks; new in this pass:

- all vehicle types use realistic models
- six motion-capture checks: clips loaded, idle, run, crouch idle, crouch walk, jump through the flight
- interior shell and furniture mounted; the shell streams as its own region
- H sounds the horn while driving; a horn startles nearby pedestrians
- LOW sustains 30+ FPS once settled (after a 14 s wait at the end of the run)
- "traffic is moving" now averages six samples over 3 s (one snapshot had caught all cars at a light)

| Run | Result |
|---|---|
| auto → LOW, final run | **31 / 33 pass, 1 skipped.** Failed: "LOW sustains 30+ FPS once settled" (18.7 FPS, p95 67 ms) and "jump mocap through the flight" (max weight 0.777; it passed with weight 1 in the three earlier runs of this pass, and the 40 ms sampling missed the peak while frames were slow). |
| auto → LOW, the three earlier runs of this pass | 30/30, 32/32 and 32/32 with 1 skipped. The settled check did not exist yet in these. |
| MEDIUM, final run | **33 / 33 pass** (ready 23034 ms). |
| MEDIUM, first run | 32 / 33: "KeyS moves player camera-relative" moved 0.33 m instead of about 2.7 m (alignment 1.000). It passed in the re-run; not reproduced. |

Recorded in `v5/metrics.json`: ready 11498 ms, idle 45.9 FPS,
driving 45 FPS, settled 18.7 FPS, warm-up
4894 ms, 0 console errors.

Other scripted views: `tools/shots/interiors.json` (8 views, LOW and
MEDIUM, before and after; `screenshots/v5-interiors/`) and
`tools/shots/vehicles.json` (7 views, LOW and MEDIUM;
`screenshots/v5-vehicles/`).

## 4. Long-duration

Only 3-minute runs (see `PERFORMANCE_REPORT.md` §4): no resource growth.
No 30-minute or multi-hour soak was run.
