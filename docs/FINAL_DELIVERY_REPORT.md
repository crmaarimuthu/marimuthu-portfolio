# Final delivery report: open-world portfolio v2

- **Branch:** `feature/aaa-open-world-portfolio-v2`, based on `main@54d2925`. It is pushed with pull request #16 to `main` and is **not merged**.
- **Test machine:** all verification ran on one laptop with an Intel UHD 620, in Chrome on Windows 11. HIGH and ULTRA run at 2–6 FPS there, so they were used for screenshots only.

## Third pass (PR #16 follow-up)

This pass worked through the review of PR #16: realistic vehicles, mocap
locomotion, detailed interiors, streaming, loading time, AI and fallbacks.

**Done and verified**
- **Vehicles.** The taxi, police car, SUV, van, box truck, pickup, sedan and motorcycle are now vinish.dev models (CC BY 4.0), each with a close and a far mesh (`tools/prepare-vehicle-models.mjs`). LOW draws only the far mesh. No Kenney vehicle remains. B "all vehicle types use realistic models", S `v5-vehicles/`. `public/models` grew from 14 to 27 MB (vehicles 19 MB); all vehicle types are preloaded at start-up, and LOW downloads only the far meshes.
- **Motion capture.** CMU Graphics Lab clips for run, jump, crouch idle and crouch walk, retargeted to the shared skeleton by `tools/retarget-mocap.mjs`. Six browser checks confirm that each clip reaches full weight in its gait.
- **Interiors.** The home, cafe and studio now have:
  - Poly Haven CC0 PBR finishes: plaster, oak, brick and screed, plus skirting and window boards
  - plaster ceilings with pendants and LED panels, and pooled lights at the fittings
  - 11 more CC0 furniture models, 33 in total
- **Accessibility.** Each entrance is step-free, with a threshold plate, a contrast strip and glazing bands. A unit test keeps a 0.9 m route and a 1.5 m turning square clear of furniture. This was not audited against a building code.
- **Fallbacks, each measured:**
  - Transmission glass became alpha-blended glass, because it rendered the scene a second time every frame (cafe at night on LOW: 21.7 → 35.3 FPS in one probe).
  - On LOW, which has no pooled lights, a warm hemisphere fill lights the rooms after dark (S `after-low-fill-*-night.jpg`).
- **Loading.**
  - Shader programs are now issued before the texture uploads, so compilation and upload overlap. LOW warm-up fell from 5.0–6.0 s to 3.1–3.7 s.
  - LOW is playable in 8.0–9.0 s in three clean runs, and 9.9–11.8 s inside the browser suite.
  - Room models download in parallel instead of as a Suspense waterfall: 6 s → 4 s.
- **AI and audio.**
  - Pedestrians predict vehicle paths over 1.8 s: they hurry across, side-step, hesitate, and are startled by horns.
  - Traffic honks when the player blocks it (2.5 s, then every 6 s).
  - The H horn now works. It was bound before, but nothing listened to it.

**Not done, or partial**
- **City chunk streaming is not done.** Interiors stream as separate shell and furniture regions, but the city blocks, terrain and traffic stay mounted.
- **Rendering techniques.** No technique from the 38-technique matrix was added, so the matrix is unchanged at 31 verified, 5 partial, 1 unverified and 1 not implemented. The work went into the two fallbacks above. The missing items (FFT ocean, WebGPU, KTX2, CSM, SSR, probes, lightmaps, TAA) either need tools that are not available or do not fit the LOW budget on the UHD 620.
- **Sustained 30+ FPS on LOW is not met everywhere:**
  - It is met at spawn (45.9–48.6 FPS), driving (45–50.7) and in most interior views (33.9–40.3).
  - The browser suite's new "settled" check **fails**: 18.7–20.8 FPS at the end of the 4-minute run. The cause is not known.
  - Every teleport is followed by 8–10 s of slow frames, which the pre-pass build `96d322b` also shows.
  - The LOW cafe at night ran at 21.6–22.5 FPS in the final capture.
- **MEDIUM** still compiles about 4 programs after ready, causing a 250–430 ms first-frame hitch.
- **Traffic honking** is verified by unit tests only; no browser run has a car queue behind the player yet.

## Summary of the second pass

This pass worked through the gaps listed in the first hand-off.

**Graphics**
- 31 of the 38 requested techniques are implemented and verified. Several of them are labelled approximations, for example the screen-space volumetric light and the planar mirror in place of ray tracing.
- 5 are partial, 1 is implemented but not verified (water flow maps), and 1 is not implemented (FFT ocean).
- The matrix is in `docs/architecture/RENDERING_PIPELINE.md`.
- New since the first hand-off:
  - planar water reflections
  - volumetric-light approximation
  - PCSS
  - ray-marched clouds
  - GPU particles
  - facade edge bevel
  - surf flow map
  - lacy surf foam
  - noon IBL normalisation

**Assets**
- The player's car is a realistic CC-BY model (Khronos CarConcept), with its badges removed, three LODs and compression.
- People use Renderpeople mocap, retargeted so both rigs blend idle → walk.
- 22 Poly Haven CC0 models furnish three walkable interiors.
- All GLBs are meshopt + WebP; `public/models` went from 37 to 14 MB.

**AI and audio**
- Lane-graph traffic with IDM following, signals, intersection reservations, and yielding to people and the player.
- Pedestrians on a sidewalk graph, with zebra crossings, gap acceptance and avoidance.
- Procedural Web Audio with mute.

**Engine**
- Distance streaming of interiors. Content compiles before it appears.
- Shader-loading fixes: off-thread texture decode, batched uploads, and no duplicate compile of every lit shader (MEDIUM 78 → 50 programs).
- An adaptive quality governor with an AUTO choice.
- Traction control. It fixes a spin that the browser test found.

**Controls:** the corrected controls from the first hand-off still pass in
the browser, with alignment 1.000 for each key on LOW and on MEDIUM.

This is a large step up from the baseline, but it is **not** comparable to
commercial open-world games. See "Known gaps".

## Evidence

Third-pass figures first. The second-pass figures follow in brackets.

| Check | Result | Where |
|---|---|---|
| Lint, typecheck, build | pass, 0 lint warnings | TEST_REPORT §1 |
| Unit tests | 473 / 473 in 60 files (second pass 440 / 56, first hand-off 392, baseline 318) | TEST_REPORT §2 |
| Browser checks, auto (LOW) | **31 / 33, 1 skipped.** Fails: "LOW sustains 30+ FPS once settled" (18.7 FPS) and "jump mocap through the flight" (weight 0.777; it passed in the three earlier runs) | TEST_REPORT §3, `screenshots/v5/` |
| Browser checks, MEDIUM | 33 / 33 (an earlier run: 32 / 33, with a KeyS move not reproduced) | TEST_REPORT §3, `screenshots/v5-medium/` |
| Interior and vehicle views | before/after on MEDIUM and LOW, plus LOW night with the fill fallback | VISUAL_COMPARISON "Third pass" |
| Startup (third pass) | LOW ready in 8.0–9.0 s (clean), warm-up 3.1–3.7 s; MEDIUM 13.3 s | PERFORMANCE_REPORT "Third pass" |
| (second pass) Browser checks | LOW 21 / 21 plus 1 skipped; MEDIUM 22 / 22 | TEST_REPORT §3 |
| Technique screenshots | 10 on/off pairs and a rain shot on HIGH, plus car, people, interiors, traffic, IBL and foam | VISUAL_COMPARISON |
| Per-technique cost | measured on MEDIUM and HIGH. The noise floor is about ±40 ms on HIGH, so the numbers are indicative only. | PERFORMANCE_REPORT §3 |
| Performance | LOW 35 FPS on foot and driving (dynamic resolution holds about 38); MEDIUM 10–12 FPS | PERFORMANCE_REPORT §1 |
| Startup | longest freeze 4.8–5.0 s → 1.7–2.0 s; ready in 12.7 s on LOW | PERFORMANCE_REPORT §2 |

## Commits after the first hand-off (`1f98b1d`)

| Commit | Content |
|---|---|
| `86ca1bc` | Realistic licensed car, compressed characters with shared mocap clips |
| `30ec7f5` | Lane-graph traffic with IDM; pedestrian crossings and avoidance |
| `6d50c0f` | Procedural audio |
| `fbcba50` | Startup: no hidden first frame, off-thread texture decode |
| `7ceba5a` | Sky IBL normalised by sun height |
| `c5b1bbc` | Distance-streamed interiors with Poly Haven CC0 furniture |
| `63af80e` | Stop compiling every lit shader twice |
| `350d93b` | Adaptive quality governor and AUTO |
| `75d0a62` | Never show the `TODO_USER_INPUT` placeholder in the world |
| `e9432db` | Volumetric light, planar reflections, PCSS, ray-marched clouds, GPU particles |
| `ee9674a` | Traction control |
| `a58c822` | Edge bevel, surf flow map, mirror frustum skip |
| `bbca5a0` | Browser systems scenario; robust driving and HUD checks |
| `e62f0c7`, `b9d375d` | Lacy foam, HUD overlap fix, LOW car LOD, docs and evidence |

**Third pass**

| Commit | Content |
|---|---|
| `5800bff` | Realistic licensed models for every vehicle type |
| `5c1a89c` | CMU motion capture for run, jump, crouch idle and crouch walk |
| `96d322b` | Browser checks for the mocap clips and vehicle types |
| `b1359d7` | Interior PBR finishes, ceilings, lighting and accessible entrances |
| `05e86d8` | Shader compilation overlapped with texture upload |
| `8c4e3a8` | Pedestrians evade vehicles, traffic honks, a working horn |
| (final) | Settled-FPS browser check, reports and screenshots |

## Documents

| Area | Files |
|---|---|
| Architecture | `docs/architecture/`: RENDERING_PIPELINE (the 38-technique matrix), WORLD_ARCHITECTURE (streaming), PHYSICS_AND_CONTROLS, ASSET_PIPELINE, NPC_AND_TRAFFIC_AI |
| Status | `docs/implementation/IMPLEMENTATION_STATUS.md` |
| Testing | `docs/testing/`: TEST_REPORT, VISUAL_COMPARISON, PERFORMANCE_REPORT, `perf/*.json` |
| Licences | `assets/ASSET_LICENSES.md`, plus the in-game Credits tab |

## Known gaps (honest list)

**Not implemented**
- FFT ocean (a Gerstner wave sum is used instead)
- WebGPU
- KTX2 (no Basis encoder available)
- CSM
- SSR
- local reflection probes
- lightmaps
- contact shadows (SSAO instead)
- GTAO (N8AO SSAO instead)
- auto exposure (a time-of-day curve instead)
- MSAA and TAA (SMAA only, from MEDIUM up)
- lane changes and despawn rings (pedestrian reactions are now partial)
- IK, ragdoll, swimming, climbing

**Never claimed:** hardware ray tracing, full GI, fluid simulation.

**Partial**
- Sprint plays the run clip faster. There is no separate fall or landing clip.
- Pedestrians have no hit reaction or ragdoll.
- The facade bevel is a shading effect, not geometry.
- Trees have one level of branching, not a fractal.
- Streaming covers the interiors and props only; the city, terrain and traffic are always mounted.
- Interior furniture is placed by hand, and some items float or sink by about 1 cm. On LOW the night fill is ambient, so it casts no pools of light.
- The IBL comes from a procedural HDR sky, not a photographic HDRI.

**Not verified**
- The water flow map, as a still image.
- The governor stepping in a long browser session.
- HIGH and ULTRA performance on suitable hardware.
- Mobile, touch and gamepad on real devices.
- The Linux CI smoke test.
- Traffic honking in a browser run.

**Performance**
- Time to playable: LOW 8–9 s in clean runs and 10–12 s in the suite; MEDIUM 13–23 s.
- The LOW "settled" check fails at the end of the full run (18.7–20.8 FPS), and the LOW cafe at night measured 21.6–22.5 FPS in one capture.
- MEDIUM has a 250–430 ms hitch from late shader compiles.
- The laptop throttles thermally within minutes.

**Blocked:** the Notion reference page returned only its JavaScript shell.

## Constraints respected

- No GTA or Rockstar assets, branding or code, and no ripped models.
- Trademark logos were removed from the CC-BY car.
- No paid services or assets.
- Portfolio content unchanged, with no invented qualifications or results. The placeholder sentinel is hidden, not filled in.
- No force-push and no merge.
- Tests are reported only as executed.

## Recommended next steps

1. Find what causes the LOW slowdown at the end of the run. Start by logging the GPU clock and render scale next to the settled sample.
2. Chunked streaming of the city blocks and traffic for the outer districts.
3. Attribute and pre-compile the 4 late programs on MEDIUM.
4. A browser scenario where a traffic car queues behind the player, to see honking end to end.
5. Run `world-cost` with GPU timer queries on a desktop GPU.
6. KTX2, once a Basis encoder can be added to the build.
