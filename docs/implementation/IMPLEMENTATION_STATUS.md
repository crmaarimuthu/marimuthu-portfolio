# Implementation status

Status values:

- **Implemented and verified** (V): it works, and executed evidence shows it.
- **Implemented but not verified** (I): the code exists, but no test or screenshot shows it working.
- **Partially implemented** (P)
- **Blocked** (B)
- **Not implemented** (N)

Evidence keys:

- **U** = unit test, run with `npm run test`.
- **B** = browser check, run with `npm run test:world` (see TEST_REPORT).
- **S** = screenshot in `docs/testing/screenshots/upgraded*`, reviewed by eye.
- **M** = measured in PERFORMANCE_REPORT.

All verification ran on one laptop: Intel UHD 620, Chrome, Windows 11.
HIGH and ULTRA were never seen running on suitable hardware.

## Controls and input

| Item | Status | Evidence / note |
|---|---|---|
| W/S/A/D camera-relative, correct directions | V | U (playerMovement), B (alignment 1.000 each) |
| Diagonal normalisation | V | U |
| No stuck keys (blur, visibility, auto-repeat) | V | U (auto-repeat, `reset`; pad disconnect). The blur and visibility listeners in `useKeyboardInput.ts` call `reset`; that wiring is checked by reading the code, not by a test. |
| Keys ignored in text fields | I | Code in `useKeyboardInput.ts`. No text field exists in `/city` to test against. |
| Shift sprint, Alt walk | V | U |
| Space jump / handbrake | V | U, B (handbrake stops car) |
| C crouch | V | U (crouch speed). No crouch animation clip. |
| E interact, enter/exit vehicle | V | B (vehicle entered) |
| F context action | I | Pre-existing sit/stand. Not exercised by the browser tests. |
| V camera cycle | V | U (store cycle). Camera poses themselves not checked in the browser. |
| M map, Esc pause | V | B |
| Configurable controls | V | U (rebind, sanitise; a bug found and fixed), S (pause menu) |
| Mobile joystick | V (pre-existing) | U (joystickMath). Not tested on a device this session. |
| Gamepad | V | U (7 tests with a fake standard pad). No physical pad tested. |

## Character and cameras

| Item | Status | Evidence / note |
|---|---|---|
| Idle, walk, run, sprint, crouch, jump, fall | P | Speeds and states in U. One walk clip is time-scaled; there is no blend tree. |
| Step-up, slide along walls | V | U |
| Stairs, climbing, swimming, IK, ragdoll | N | |
| Third person (zoom, collision) | V | U (cameraCollision), S |
| First person | I | |
| Vehicle chase / far / hood | P | The chase camera is shown in S, the other two are not |
| Cinematic idle camera | I | |
| Free orbit / photo mode | N | |

## Vehicles

| Item | Status | Evidence / note |
|---|---|---|
| Dynamic bicycle model, gearbox, handbrake | V | U (24), B (steer sign, handbrake) |
| Fixed timestep with interpolation | V | U (`fixedStep.test.ts`: frame-rate independent, catch-up capped) |
| Sedan, sports car, SUV, motorcycle | P | All drivable. The SUV shares the car spec. Models are Kenney low-poly. |
| Motorcycle lean | V | U (`motorcycleLean`) |
| Suspension | P | Visual pitch and roll only, no springs |
| Damage, fuel, radio | N | |

## World

| Item | Status | Evidence / note |
|---|---|---|
| Procedural buildings with windows, storefronts, night lights | V | S (spawn, night) |
| Roads, kerbs, markings, street lamps | V | U (markings on road, intersections clear), S |
| Terrain, hills, beach | V | U (plateau flat, beach slope), S (horizon) |
| Ocean (Gerstner, foam, depth colour) | I | No capture faces the sea |
| Vegetation (3 species, near/far LOD) | V | U (layout, density, no trees on roads or in the sea), S |
| Districts | P | One downtown grid, beach and forest ring. No distinct districts with their own content. |
| Interiors | P | Office only (pre-existing) |
| Portfolio exhibits from real data | V (pre-existing) | Content files unchanged on this branch |
| Streaming | N | The whole world mounts at once |

## Environment

| Item | Status | Evidence / note |
|---|---|---|
| Day/night with solar path | V | U (solar), S (morning, sunset, night) |
| Weather: clear, overcast, rain, fog | V | S (rain) |
| Wet roads and puddles | P | Darkening visible in S. Puddles not visible after 4 s of rain. |
| Clouds | P | 2.5D fbm dome, not volumetric |

## Rendering

See RENDERING_PIPELINE for the per-technique table. In summary:

- **V**:
  - PBR
  - IBL
  - bloom
  - ACES
  - PCF shadows
  - fog
  - rain particles
  - clearcoat
  - dynamic resolution
- **I**:
  - SSAO (HIGH and above)
  - DoF
  - motion blur
  - soft shadow radius
- **N**:
  - planar reflections
  - volumetric light
  - PCSS
  - FFT ocean
  - ray tracing
  - global illumination

## Performance

| Item | Status | Evidence / note |
|---|---|---|
| Presets LOW to ULTRA, plus auto | V | U (quality), M |
| GPU-aware auto preset | V | U, M (UHD 620 → LOW, 39–45 FPS) |
| Instancing (buildings, trees, markings, lamps) | V | M (259 draw calls vs 734) |
| Vegetation LOD | V | Code plus draw-call counts |
| Dynamic resolution | V | M (render scale 0.68 in metrics) |
| Adaptive shadows | P | Off on LOW. Map size per preset. No cascades. |
| Shader warm-up before play | V | B (`shadersReady`), M |
| Mount compile stall | B | ~8–9 s GPU-process compile, see PERFORMANCE_REPORT §2 |
| Texture and mesh compression | N | |
| Object pooling | N | |

## HUD and UI

| Item | Status | Evidence / note |
|---|---|---|
| Minimap, map, waypoints | V | B, S |
| Speedometer | V | S |
| FPS counter | I | Setting exists, no screenshot |
| Pause and settings menu | V | B, S |
| Compass | P | Heading caption on the minimap; no compass strip |
| Loading screen | V (pre-existing) | |
| Accessible conventional portfolio | V (pre-existing) | `/` page plus the no-WebGL fallback |

## AI and audio

| Item | Status | Evidence / note |
|---|---|---|
| Traffic: signals, stop lines | V (pre-existing) | U (trafficFlow) |
| Traffic: car following, yielding, routing | N | Design in NPC_AND_TRAFFIC_AI §2 |
| Pedestrians on pavement loops | V (pre-existing) | |
| Pedestrian avoidance and crossing | N | |
| Audio and mute | N | Settings fields exist, but no sound plays |

## Process

| Item | Status | Evidence / note |
|---|---|---|
| Audit, branch, logical commits | V | git log |
| Notion reference page | B | The fetch returned only the JS shell, see the audit |
| Asset licences | V | `assets/ASSET_LICENSES.md` |
| Long-duration test | P | 3 min drift runs (M). No hour-long soak. |
| CI browser smoke | I | `tools/city-browser-smoke.mjs` exists, but was not run in CI this session |
