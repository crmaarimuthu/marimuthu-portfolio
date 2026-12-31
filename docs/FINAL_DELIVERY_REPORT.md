# Final delivery report: open-world portfolio v2

- **Branch:** `feature/aaa-open-world-portfolio-v2`, based on `main@54d2925`. It is pushed with a pull request to `main` and is **not merged**.
- **Test machine:** all verification ran on one laptop with an Intel UHD 620, in Chrome on Windows 11. HIGH and ULTRA run at 2–6 FPS there, so they were used for screenshots only.

## Summary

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

| Check | Result | Where |
|---|---|---|
| Lint, typecheck, build | pass | TEST_REPORT §1 |
| Unit tests | 440 / 440 in 56 files (first hand-off 392, baseline 318) | TEST_REPORT §2 |
| Browser checks, auto (LOW) | 21 / 21 pass, 1 skipped (particles: LOW has no budget) | TEST_REPORT §3 |
| Browser checks, MEDIUM | 22 / 22 pass | TEST_REPORT §3 |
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
| (final) | Lacy foam, HUD overlap fix, LOW car LOD, docs and evidence |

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
- lane changes, despawn rings, pedestrian reactions
- IK, ragdoll, swimming, climbing

**Never claimed:** hardware ray tracing, full GI, fluid simulation.

**Partial**
- Most vehicle types (taxi, SUV, police car, van, trucks, motorcycle) are still Kenney low-poly models. Only the CarConcept is realistic.
- There are no run, sprint, crouch or jump mocap clips; run and sprint time-scale the walk.
- The facade bevel is a shading effect, not geometry.
- Trees have one level of branching, not a fractal.
- Streaming covers the interiors and props only; the city, terrain and traffic are always mounted.
- Interiors are bare rooms: untextured walls and floors, no ceilings.
- The IBL comes from a procedural HDR sky, not a photographic HDRI.

**Not verified**
- The water flow map, as a still image.
- The governor stepping in a long browser session.
- HIGH and ULTRA performance on suitable hardware.
- Mobile, touch and gamepad on real devices.
- The Linux CI smoke test.

**Performance**
- Time to playable is still 12–25 s on the UHD 620 (GPU shader compile).
- LOW lost about a fifth of its frame rate to the added content.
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

1. Licensed realistic models for the remaining vehicle types, prepared with `tools/prepare-car-model.mjs`.
2. Run, jump and crouch mocap clips.
3. Textured interior shells with ceilings.
4. Run `world-cost` with GPU timer queries on a desktop GPU.
5. KTX2, once a Basis encoder can be added to the build.
6. Chunked streaming of the outer districts.
