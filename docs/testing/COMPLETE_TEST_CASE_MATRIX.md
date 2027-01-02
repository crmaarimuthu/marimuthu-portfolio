# Test case matrix: TC-01 to TC-40

## Evidence layers

- **Unit**: Vitest, `npm run test`. This pass: 70 files, 560 tests, all passing.
- **Browser**: `npm run test:world`. It runs `tools/world-capture.mjs` and `tools/world-assert.mjs`
  against the production build in headless Chrome on the Intel UHD 620; every check is listed in
  `tools/world-assert.mjs`. This pass: 48 of 48 passed, 1 skipped (GPU particles need MEDIUM).
- **Play audit**: `tools/world-play-audit.mjs`, real keyboard and mouse input with a visibility
  probe. Results are in `docs/testing/audit/<label>/report.json`.
- **Seat shots**: `tools/world-seat-shots.mjs`, per-vehicle pose, visibility, reach and hood camera.
- **Ground check**: `tools/world-ground-check.mjs`, the driven car on the plateau, the east-edge hills and the beach.

## Coverage values

- **Covered**: at least one executed test asserts the behaviour.
- **Partly**: some of the behaviour is asserted; the gap is named.
- **None**: nothing executed asserts it.

## Matrix

| TC | Area | Unit tests | Browser / audit checks | Coverage |
|---|---|---|---|---|
| TC-01 | Application startup | `capability.test.ts`, `quality.test.ts` | "world ready after clicking through from the portfolio" (audit); time to ready in `report.readyMs` | Covered |
| TC-02 | Portfolio navigation | `portfolioContent.test.ts`, `portfolioTypes.test.ts`, `useCityTravelStore.test.ts`, `pathPhase.test.ts` | "portfolio has a link into the 3D city" (audit); "portfolio page has no console errors" | Covered |
| TC-03 | World loading | `worldLayout.test.ts`, `cityLayout.test.ts` | "shaders compiled before play"; world ready (audit) | Covered |
| TC-04 | Asset loading | `mocapClips.test.ts`, `propMaterials.test.ts` | "all vehicle types use realistic models", "realistic licensed car models in the scene", "mocap clips loaded" | Covered |
| TC-05 | Player visibility | `cameraCollision.test.ts` (min boom, exit aim, heights) | "driver visible and on screen when seated / while driving", "player on screen after getting out"; audit anomalies `player-hidden`, `player-off-screen`, `camera-inside-player` | Covered |
| TC-06 | Vehicle visibility | `cameraCollision.test.ts` (vehicle boom) | "camera outside the driven vehicle"; audit anomalies `vehicle-hidden`, `camera-inside-vehicle`, `vehicle-off-screen` | Covered |
| TC-07 | Vehicle entry and exit | `vehicleLifecycle.test.ts` (10), `collision.test.ts` (oriented boxes), `vehicleReach.test.ts` (7), `approachPath.test.ts` (5), `exitSpot.test.ts` (5) | "exit runs EXITING then ON_FOOT", "lifecycle counted one entry and one exit", "E at a long truck's tailgate gets in", "the walk to the door goes round the body", "E gets the driver out at the city edge"; audit: 20 cycles × 8 vehicles (after-fix-3: 130 of 160 entries) | Covered |
| TC-08 | Motorcycle mounting and dismounting | `vehicleLifecycle.test.ts` (bike timing), `seatTargets.test.ts` (grips, pegs) | Seat shots `my-bike` (pose, reach); audit `my-bike` cycles | Covered |
| TC-09 | Character movement | `playerMovement.test.ts` (21), `InputManager.test.ts`, `keyBindings.test.ts` | "KeyW/S/A/D moves player camera-relative"; audit 8 directions, run/sprint/walk, jump, crouch | Covered |
| TC-10 | Character animations | `animationState.test.ts`, `locomotionBlend.test.ts`, `clipRetarget.test.ts`, `twoBoneIK.test.ts` | "idle / run / crouch idle / crouch walk / jump mocap"; "seated hands and feet reach their targets" | Covered |
| TC-11 | Camera transitions | `cameraCollision.test.ts` (21), `seatTargets.test.ts` (hood camera, 4) | audit: V cycles through far/hood/chase; first person on foot; camera after exit; seat shots `-hood` frames | Partly: no check of blend smoothness |
| TC-12 | Vehicle steering | `vehiclePhysics.test.ts` | "steer right turns right", "steer left turns left"; audit turn angles per vehicle | Covered |
| TC-13 | Acceleration and braking | `vehiclePhysics.test.ts` (reverse, brake, weight transfer, motorcycle paddle-back) | "handbrake stops the car"; audit forward/reverse speed, brake, handbrake | Covered |
| TC-14 | Suspension and traction | `vehiclePhysics.test.ts` (traction control RWD/FWD/truck, tyre force) | — | Partly: no spring-damper suspension exists to test |
| TC-15 | Collision detection | `collision.test.ts` (12, incl. oriented), `cameraCollision.test.ts`, `cityBoundary.test.ts` (5) | "the city edge stops a truck driven into it", "the truck's whole body stays inside the city edge"; audit `walk-stuck` findings | Covered |
| TC-16 | Building geometry | `cityLayout.test.ts`, `wallSegments.test.ts` | Screenshots (VISUAL_COMPARISON) | Partly: no automated geometry or proportion check |
| TC-17 | Building entry | `walkableLayout.test.ts`, `doorState.test.ts` | audit "walk in through the riverside-home / corner-cafe / makers-studio entrance" | Covered |
| TC-18 | Interior navigation | `officeLayout.test.ts`, `navigationGraph.test.ts`, `NavigationAgent.test.ts` | "interior shell and furniture mounted" | Partly: no walk-through of every room |
| TC-19 | Portfolio interactions | `InteractionSystem.test.ts`, `DialogueSystem.test.ts`, `workstationState.test.ts`, embedded simulation tests | — | Partly: not exercised in the browser this pass |
| TC-20 | Traffic AI | `trafficAI.test.ts`, `trafficFlow.test.ts` | "traffic is moving" | Covered |
| TC-21 | Pedestrian AI | `pedestrianAI.test.ts`, `pathLoop.test.ts` | "a horn startles nearby pedestrians" | Covered |
| TC-22 | Road connectivity | `cityLayout.test.ts`, `pathLoop.test.ts` | audit road circuit legs | Partly: the circuit bot fails some legs (tool limitation) |
| TC-23 | World chunk loading | `streaming.test.ts` | "interior streams in near the house", "interior shell streams as its own region" | Partly: only interiors stream |
| TC-24 | World chunk unloading | `streaming.test.ts` | "interior streams out when leaving" | Partly: as TC-23 |
| TC-25 | Terrain continuity | `worldLayout.test.ts`, `vehicleGround.test.ts` (4) | audit forest walk to x ≈ 170; `world-ground-check` (vehicles on the hills and beach) | Partly: no slope physics |
| TC-26 | Long-distance driving | — | audit road circuit (~450 m per lap) | Partly: the world is 0.32 km across |
| TC-27 | Day/night transitions | `solar.test.ts` | screenshots 06-08; audit time steps | Covered |
| TC-28 | Weather transitions | — | screenshot 09-rain; audit weather steps | Partly: no assertion on the transition itself |
| TC-29 | Audio | `audioMix.test.ts`, `hornGain.test.ts` | "audio starts after a user gesture", "H sounds the horn while driving"; `tools/world-audio-check.mjs` | Covered |
| TC-30 | World map and GPS | `useGameStore.test.ts` | "M opens map and click sets waypoint", "M closes map" | Partly: no GPS routing exists |
| TC-31 | Graphics techniques | `pcss.test.ts`, `particlePool.test.ts` | "PCSS shadow patch installed", "GPU particles alive (MEDIUM+)"; technique screenshot pairs | Partly: most techniques are verified by screenshots |
| TC-32 | Graphics presets | `quality.test.ts`, `qualityGovernor.test.ts` | `QUALITY=MEDIUM npm run test:world` | Covered |
| TC-33 | Mobile controls | `joystickMath.test.ts` | — | Partly: no touch device tested |
| TC-34 | Gamepad | `gamepad.test.ts` (fake standard pad) | — | Partly: no physical pad |
| TC-35 | Memory leaks | — | audit `renderByLoop` (geometries, textures, programs) and heap; per-minute counts in the 60-minute runs | Partly: counts recorded (flat except after a tier change, G24), no leak assertion |
| TC-36 | GPU resource disposal | — | as TC-35 | None: no disposal assertion |
| TC-37 | Cold startup | — | audit `readyMs`; `tools/world-startup-probe.mjs` | Partly: measured, not asserted |
| TC-38 | Warm startup | — | `tools/world-startup-probe.mjs` | Partly: measured, not asserted |
| TC-39 | Sustained FPS | `qualityGovernor.test.ts` (incl. the GPU ceiling) | "LOW sustains 30+ FPS once settled", "the quality governor stays at LOW on a pre-Xe Intel GPU"; audit `fpsByLoop`; 60-minute fixed-view runs (`tools/world-sustained-fps.mjs`) | Covered |
| TC-40 | Production deployment | — | the browser suite runs against `next build && next start` | Partly: no deployment to a host was tested |

## Regression tests added for the bugs found in this pass

See `docs/audit/ALL_BUGS_AND_ROOT_CAUSES.md` for the bugs themselves.

| Bug | Regression test |
|---|---|
| G1 driver hidden | Browser: "driver visible and on screen when seated / while driving" |
| G2 instant teleport | Unit: `vehicleLifecycle.test.ts`. Browser: "exit runs EXITING then ON_FOOT" |
| G3 camera in player | Unit: `cameraCollision.test.ts` "obstacle height", min boom. Audit anomaly counts |
| G4 camera after exit | Unit: `clearestBoomYaw` tests (incl. shoulder offset). Browser: "player on screen after getting out" |
| G5, G6 exit refused | Seat shots `exitMs` and `exitBlocked` for 8 vehicles |
| G7 square vehicle boxes | Unit: `collision.test.ts` "oriented walls", `cameraCollision.test.ts` oriented wall |
| G9 bike reverse | Unit: "a motorcycle is paddled backwards" |
| G18 hands short of the wheel and grips | Browser: "seated hands and feet reach their targets (< 6 cm)"; seat shots `reach` |
| G12 portfolio page errors | Unit: `pathPhase.test.ts`. Browser: "portfolio page has no console errors" |
| G13 reach to the centre | Unit: `vehicleReach.test.ts` (tailgate; car beats a bike with a nearer centre). Browser: "E at a long truck's tailgate gets in" |
| G14 walk through the body | Unit: `approachPath.test.ts`. Browser: "the walk to the door goes round the body, not through it" |
| G15 hood camera in the body | Unit: `seatTargets.test.ts` "hood camera". Seat shots `-hood` frames |
| G16 vehicles at y = 0 | Unit: `vehicleGround.test.ts` (incl. the east-bound regression). `world-ground-check` |
| G17 boom through walls | Unit: `squeezeBoom` tests in `cameraCollision.test.ts` |
| G19 phantom speed at the city edge | Unit: `cityBoundary.test.ts` (truck driven into the west edge comes to rest). Browser: "the city edge stops a truck driven into it", "the truck's whole body stays inside the city edge" |
| G23 interior compile after unmount | Unit: `compileSafely.test.ts`. Browser: "no console errors", interior stream in/out |
| G24 governor climbs past the GPU ceiling | Unit: `qualityGovernor.test.ts` GPU-ceiling tests. Browser: "the quality governor stays at LOW on a pre-Xe Intel GPU" |
| G20 no exit spot beside a long truck | Unit: `exitSpot.test.ts` (candidates outside the body for every model; the west-edge case). Browser: "E gets the driver out at the city edge" |
