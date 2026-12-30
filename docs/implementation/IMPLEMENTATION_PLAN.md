# Implementation plan

The plan was ordered by what blocked the user first, as found in the
audit (`docs/audit/CURRENT_WORLD_AUDIT.md`):

1. Broken controls.
2. Unplayable frame rate on integrated GPUs.
3. The cartoon look.

Breadth came last. Each phase ended with the quality gate, and the
browser checks were added once they existed.

## Done on this branch (`feature/aaa-open-world-portfolio-v2`)

| # | Phase | Commit | Exit criteria |
|---|---|---|---|
| 0 | Tooling: Playwright capture, CPU profile, per-technique cost | `14582fb` | Baseline captured, numbers in the audit |
| 1 | Controls: one coordinate frame, camera-relative locomotion, mirrored A/D and steering fixed, rebindable input, gamepad, dynamic bicycle vehicle model, fixed 120 Hz step | `3f1156f` | Unit tests for each direction, and the browser direction check passes |
| 2 | World and rendering: PBR library, procedural buildings, terrain, ocean, vegetation, sky, weather, post-processing, LightPool, GPU quality ceiling, shader warm-up | `d9f160d` | Auto preset reaches 39–45 FPS on UHD 620 (was 6), 0 console errors |
| 3 | HUD: pause and settings, controls rebinding, map with waypoints, minimap, speedometer, FPS | `bdd2bcf` | Browser pause and map checks pass |
| 4 | Browser regression: pass/fail assertions over capture runs (`npm run test:world`) | `689d3b3` | 15/15 on the upgraded build, 0/8 on the baseline |
| 5 | Evidence and docs: reports, tests for previously untested modules, rebind fix | this commit | Quality gate passes |

## Next, in priority order (not started)

| # | Work | Why next | Acceptance |
|---|---|---|---|
| 6 | Remove the ~8–9 s mount compile stall | It is the largest remaining user-visible problem | Time to playable under 6 s on UHD 620. Approach: fewer unique programs (merge facade, terrain and surface patches), and stage mounting so early layers compile while the loading screen shows. |
| 7 | Replace the Kenney vehicles with CC0 realistic models | Toy cars are the weakest visual element | Licence row in ASSET_LICENSES, draw calls per car no higher than now |
| 8 | Car following (IDM) and yielding to the player | Traffic ignores the player today | Tests listed in NPC_AND_TRAFFIC_AI §2 |
| 9 | Audio: engine, ambience, footsteps, mute | Settings already store `muted` and `masterVolume` | Mute stops all output. No audio context starts before the user interacts. |
| 10 | KTX2 textures and meshopt GLBs | Download size (public/models is 37 MB) | Same screenshots, smaller transfer |
| 11 | Chunked streaming for the forest ring and districts | Needed before the map grows | Steady memory while driving across the map |
| 12 | Planar reflection for wet roads and the sea (HIGH and above only) | Biggest realism gain left for capable GPUs | Toggle, A/B screenshots, measured cost on a discrete GPU |
| 13 | Playwright run on a discrete GPU and in CI | All perf numbers come from one Intel laptop | Report HIGH/ULTRA numbers |

Out of scope unless a capable target GPU is confirmed: volumetric
lighting, FFT ocean, PCSS, and ray-marched 3D clouds.
