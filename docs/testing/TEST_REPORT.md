# Test report

Only results that were actually executed are listed. Machine: Windows 11,
Node 24, Chrome, Intel UHD 620. Branch `feature/aaa-open-world-portfolio-v2`.

## 1. Quality gate

| Command | Result |
|---|---|
| `npm run lint` | pass (0 errors, 0 warnings) |
| `npm run typecheck` | pass |
| `npm run test` (Vitest) | **392 / 392 pass, 47 files** (baseline: 318 / 318) |
| `npm run build` | pass, `/` and `/city` static |

Each intermediate commit (`3f1156f` controls/physics, `d9f160d` world) was
also typechecked on its own in a temporary worktree. The controls/physics
commit additionally ran 103 player/vehicle/engine tests there.

The final gate (all four commands above) was re-run on the hand-off commit
after the last code change.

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

**Still not unit-tested** (code exists): input suspension, `selectEmitters`
(LightPool), `nextRenderScale`, `cameraRig.ts`, `rollWeather`, and the
listener wiring in `useKeyboardInput.ts`.

## 3. Browser regression checks (real production build in Chrome)

Run: `npx next start -p 3100`, then `npm run test:world`, which runs
`world-capture.mjs` and then `world-assert.mjs`. Headed Chrome, auto
quality (LOW on this GPU).

Final run, on the hand-off build:

```
PASS  KeyW moves player camera-relative  (moved 0.97 m, alignment 1.000)
PASS  KeyS moves player camera-relative  (moved 1.26 m, alignment 1.000)
PASS  KeyD moves player camera-relative  (moved 0.72 m, alignment 1.000)
PASS  KeyA moves player camera-relative  (moved 1.39 m, alignment 1.000)
PASS  vehicle entered  (my-car)
PASS  steer right turns right  (Δheading -1.292 rad)
PASS  steer left turns left  (Δheading 0.572 rad)
PASS  handbrake stops the car  (speed 0.00 m/s)
PASS  Esc pauses  ({"paused":true,"menu":true})
PASS  no movement while paused  (0.000 m)
PASS  Esc resumes  (false)
PASS  M opens map and click sets waypoint  ({"x":68.09,"z":34.27,"label":"Waypoint"})
PASS  M closes map  (true)
PASS  no console errors  ()
PASS  shaders compiled before play  (warm-up 6074 ms)

15/15 checks passed for "upgraded" (auto, ANGLE (Intel, Intel(R) UHD Graphics 620 …, D3D11)).
```

In this run the player moved 0.7–1.4 m per held key, against 2.6 m in the
previous run. The warm-up took 6.1 s (previously 5.4 s) and ready came
at 18.2 s (previously 12.9 s). In other words, frames were stalling while
the keys were held. That fits the laptop's thermal variance described in
PERFORMANCE_REPORT §4. The direction checks still have plenty of margin:
the threshold is 0.5 m and the alignment was 1.000 for every key.

Frame metrics from the same run: idle 43.5 FPS, 259 draw calls, 146k
triangles. Driving 48.9 FPS, 92 draw calls, 99k triangles, at render
scale 0.76.

A forced-MEDIUM capture (`upgraded-medium`) also showed correct W/A/S/D
directions: D gave dx = −2.70 at yaw 0, A gave +2.72, W gave dz = +2.80,
S gave −2.60. That run predates the HUD scenario.

The same assertions against the **baseline** capture fail 0/8. The
baseline build has no debug hook, so movement cannot be checked
numerically, and it logs the 404 texture error. The baseline direction bug
is documented visually in `baseline/02-hold-D.jpg`.

**Limits of the browser checks**

- The vehicle is entered through the debug hook (`enterNearestVehicle`),
  not by walking up and pressing E.
- Mouse look and pointer lock are not exercised; automation cannot hold a
  pointer lock.
- No gamepad, touch or mobile-viewport runs.
- Crouch, jump, sprint, the V camera cycle and key rebinding run only in
  unit tests or not at all in the browser.
- The existing Linux CI smoke (`tools/city-browser-smoke.mjs`, SwiftShader)
  was **not** run locally (it needs Linux). It should still pass, because
  the fast-travel menu and loading screen it uses are unchanged, but this
  is unverified until CI runs.

## 4. Long-duration

Only 3-minute runs (see `PERFORMANCE_REPORT.md` §4): no resource growth.
No 30-minute or multi-hour soak was run.
