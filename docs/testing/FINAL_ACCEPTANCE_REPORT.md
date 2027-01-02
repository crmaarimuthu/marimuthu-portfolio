# Final acceptance report

This report checks the build against the acceptance criteria in section 37 of the "AAA
open-world portfolio reconstruction" master prompt.

- **Build:** branch `feature/aaa-open-world-portfolio-v2`, PR #16, not merged.
- **Evidence:** tests and measurements run in this pass, on one laptop (Intel UHD 620,
  Windows 11, Chrome, auto quality → LOW).

Each criterion gets one of three verdicts:

- **Met**: executed evidence shows it.
- **Partly met**: some of it is shown, and the gap is named.
- **Not met**: the requirement is not there.

## Overall

**The build does not meet the master prompt's acceptance criteria.**

- **Phase 0 (live audit) and Phase 1 (visibility, camera, vehicle lifecycle) are done and
  verified.**
- **Phases 2–15 were not started.** These are the 8 km world, 15 districts, 500–1,000
  buildings, city-wide streaming, the highway network and the rest of the reconstruction.
  `docs/architecture/WORLD_RECONSTRUCTION.md` records the gap and a plan.
- **The world is still 320 m × 320 m with 52 procedural buildings.** It must not be described
  as a complete open world.

## Criteria

| Criterion | Verdict | Evidence or gap |
|---|---|---|
| A substantially larger, coherent open world | Not met | 320 m × 320 m, unchanged in this pass (`WORLD_RECONSTRUCTION.md`) |
| Realistic architectural geometry | Partly met | 52 procedural buildings from 10 archetypes. The four walk-in buildings have real floors, ceilings and PBR finishes (`BUILDING_ARCHITECTURE.md`). No modular kit, no building LOD |
| Distinct city districts | Not met | A downtown grid, the beach-front strip, the beach and a forest ring; 15 districts were asked for (`CITY_DISTRICT_ARCHITECTURE.md`) |
| Detailed roads and highways | Partly met | 5 road segments with crossings, signals, kerbs, markings and 21 street lights. No highways, ramps, bridges or tunnels |
| Realistic cars and motorcycles | Met for the models | 8 vehicle types from licensed vinish.dev models, CC BY 4.0 (`assets/ASSET_LICENSES.md`); browser check "all vehicle types use realistic models". The driving model is planar: no suspension and no slope forces (`VEHICLE_PHYSICS.md`) |
| Correct player and vehicle visibility | Partly met | See "Visibility" below |
| Natural character movement | Met on this machine | CMU mocap for idle, walk, run, jump and crouch, with browser checks for each clip. The audit passes all 23 on-foot, interior, beach and forest steps |
| Smooth camera controls | Partly met | Collision-aware boom, exit aim, measured hood camera per model (G3, G4, G15, G17 fixed). Open: G22, the lens reaching the body when a wall squeezes the boom. Blend smoothness is not measured |
| Functional interiors | Partly met | Home, cafe and studio stream in and out, with furniture and lights (browser checks). 3 interiors, not 20+ |
| Realistic engineering headquarters | Partly met | The office world exists from earlier passes. Not reworked in this pass |
| Believable traffic and pedestrians | Partly met | Traffic and pedestrian AI, horn startle and honking (browser checks). LOW runs 3 cars and 4 pedestrians |
| Natural lighting and materials | Partly met | PBR materials, time of day, pooled lights. LOW at night is still dark (G8, 13.5/255) |
| Dynamic weather | Partly met | Rain, fog and cloud cover with screenshots. No assertion on the transition itself |
| Continuous world streaming | Not met | Only the interiors stream; the city mounts at once (`WORLD_STREAMING.md`) |
| Stable long-distance driving | Not met | The longest road is a 112 m loop and a main road; no long-distance route exists |
| Reliable collision detection | Met on this map | Oriented vehicle boxes, swept tests, and the city edge as a wall for the whole body (G7, G19). Unit tests: `collision`, `cameraCollision`, `cityBoundary`, `exitSpot`. Browser city-edge checks |
| Responsive gameplay | Met on this machine | Camera-relative WASD with alignment 1.000; steering signs and handbrake stop (browser suite). LOW settled at 32.2–50.9 FPS in seven browser-suite runs, and held 38.6–60.4 FPS a minute over 60 minutes |
| Verified portfolio interactions | Partly met | Unit tests for interaction, dialogue and workstation state. The portfolio page has no console errors (G12 fixed). Portfolio interactions inside the 3D world are not exercised in the browser |
| Stable sustained performance | Partly met | On the final build, LOW on the UHD 620 held 36.1–60.4 FPS a minute (mean 53.7) for 60 minutes, with flat GPU resources and heap. In the run before the fix, the one sub-30 minute came from the governor stepping up to MEDIUM (G24). The earlier 18.7 FPS result was not reproduced and its cause is not established. One machine only (`SUSTAINED_PERFORMANCE_REPORT.md`) |

## Visibility (section 3 of the prompt)

| Requirement | Result |
|---|---|
| Lifecycle ON_FOOT → APPROACHING → ENTERING → DRIVING → EXITING → ON_FOOT | Met. Unit tests in `vehicleLifecycle.test.ts`; browser checks "exit runs EXITING then ON_FOOT", "lifecycle counted one entry and one exit" |
| Driver visible in every vehicle | Met. `no-visible-driver` went from 1,230 samples (baseline) to 0 (after-fix-2 and after-fix-3). Seat shots: 8 of 8 vehicles, hand and foot IK error 0 mm |
| Player visible after getting out | Met. 8 of 8 on screen at a 4.28–4.43 m boom (seats-v4); `player-off-screen` 1 sample in 24,128 |
| Camera never inside the player or vehicle | Partly met. Camera inside the player: 0 samples (baseline 69). Camera inside a vehicle: 22 of 24,128 samples (G22) |
| Motorcycle mount, hands, pegs, lean, braking posture, dismount | Partly met. Procedural IK and blends; hands on the grips and feet on the pegs at 0 mm. There are no motion-captured mount or dismount clips |
| 20 enter/drive/exit cycles per vehicle type | Partly met. after-fix-3 ran 20 cycles per vehicle; entries were 15–19 per vehicle (130 of 160) |
| Verified with screenshots and recordings | Partly met. Anomaly frames and seat shots; no video recordings committed |

About the 20 cycles:

- **Why entries were missed.** The misses come from the player being left in a vehicle: G19,
  G20 and T17 in `docs/audit/ALL_BUGS_AND_ROOT_CAUSES.md`.
- **They were fixed afterwards.** The fixes are covered by unit tests and browser checks.
- **The 20 cycles have not been repeated on the fixed build.**

## Open defects

From `docs/audit/ALL_BUGS_AND_ROOT_CAUSES.md`:

- **G8:** LOW night is still dark.
- **G11:** the earlier 18.7 FPS sustained result; not reproduced, cause not established.
- **G21:** one bike exit refused; not reproduced.
- **G22:** the camera reaches the vehicle body when a wall squeezes the boom.

## Tests run for this report

| Suite | Result |
|---|---|
| `npm run lint`, `npm run typecheck` | clean |
| `npm run test` | 70 files, 560 tests, all passing |
| `npm run test:world` | 48 of 48 checks, 1 skipped (GPU particles need MEDIUM) |
| 20-cycle play audit (after-fix-3) | 279 of 313 steps; `docs/audit/LIVE_GAMEPLAY_AUDIT.md` |
| Two 60-minute fixed-view FPS runs | `SUSTAINED_PERFORMANCE_REPORT.md` |
