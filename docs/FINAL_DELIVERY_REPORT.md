# Final delivery report: open-world portfolio v2

- Branch: `feature/aaa-open-world-portfolio-v2`, based on `main@54d2925`.
- Not pushed and not merged.
- All verification ran on one laptop: Intel UHD 620, Chrome, Windows 11.

## Summary

The `/city` world went from unplayable to playable on integrated
graphics, and its controls now work correctly.

- **Controls**:
  - Before: A and D moved the player the wrong way, steering was mirrored, Esc froze the game with no menu, and there was no way to change keys.
  - Now: all four directions are camera-relative and checked in a real browser, along with steering, pause and the map. Keys can be rebound and a gamepad works.
- **Frame rate**:
  - Before: the baseline auto-picked HIGH on a UHD 620 and ran at 6 FPS, with 734 draw calls.
  - Now: it auto-picks LOW and runs at 39–49 FPS, with 92–259 draw calls.
- **Look**:
  - Before: cartoon block buildings.
  - Now: procedural PBR facades on scanned CC0 materials, terrain with a beach and hills, an ocean, three tree species, time of day, weather, and HDR post-processing on MEDIUM and above.

This is a large step up from the baseline, but it is **not** comparable to
commercial open-world games. See "Known gaps".

## Evidence

| Check | Result | Where |
|---|---|---|
| Lint, typecheck, build | pass | TEST_REPORT §1 |
| Unit tests | 392 / 392, 47 files (baseline 318) | TEST_REPORT §2 |
| Browser regression on the hand-off build | 15 / 15 (the baseline build fails all 8 checks that apply to it) | TEST_REPORT §3 |
| Performance before/after | 6.3 → 43.5 FPS idle, 734 → 259 draw calls | PERFORMANCE_REPORT §1 |
| Screenshots | baseline vs upgraded, LOW and MEDIUM, five times of day and weather states, HUD | VISUAL_COMPARISON |

## Commits

| Commit | Content |
|---|---|
| `14582fb` | Capture, CPU profile and per-technique cost tools |
| `3f1156f` | Control fixes, camera-relative locomotion, input and rebinding, gamepad, dynamic vehicle model |
| `d9f160d` | PBR city, buildings, terrain, ocean, vegetation, sky and weather, post-processing, warm-up, quality ceiling |
| `bdd2bcf` | Pause and settings menu, map with waypoints, minimap, speedometer, FPS counter |
| `689d3b3` | Pass/fail browser checks (`npm run test:world`) |
| (hand-off) | Docs, evidence, new unit tests, key-rebind fix, warm-up safety timeout |

## Documents

| Area | Files |
|---|---|
| Audit | `docs/audit/CURRENT_WORLD_AUDIT.md` |
| Architecture | `docs/architecture/` — WORLD_ARCHITECTURE, RENDERING_PIPELINE, PHYSICS_AND_CONTROLS, ASSET_PIPELINE, NPC_AND_TRAFFIC_AI |
| Implementation | `docs/implementation/` — IMPLEMENTATION_PLAN, IMPLEMENTATION_STATUS (every requirement with a status and its evidence) |
| Testing | `docs/testing/` — TEST_REPORT, VISUAL_COMPARISON, PERFORMANCE_REPORT |
| Licences | `assets/ASSET_LICENSES.md` |

## Known gaps (honest list)

- **Startup**:
  - About 8–9 s of shader compilation while the world mounts.
  - Ready time was 12.9–18.2 s on this laptop.
- **Vehicles**: still the Kenney low-poly models, which look toy-like.
- **Not implemented**:
  - planar or screen-space reflections, volumetric light, PCSS, FFT ocean
  - streaming
  - texture and mesh compression
  - audio
  - traffic car-following and yielding, pedestrian avoidance
  - free orbit camera, IK, animation blending
- **Partial**:
  - clouds are a 2.5D dome
  - districts are one downtown grid plus a beach and a forest ring
  - suspension is visual only
  - there is a single walk clip
- **Not verified**:
  - The ocean's look: no capture faces the sea.
  - SSAO, DoF and motion blur: HIGH and above never ran on suitable hardware.
  - HIGH and ULTRA performance overall: no discrete GPU was available.
- **Blocked**: the Notion reference page returned only its JavaScript shell (see the audit).
- **Thermal limits**: MEDIUM drops from 52 to 120 ms per frame over 3 minutes on this laptop (PERFORMANCE_REPORT §4).

The constraints were respected:

- no game-extracted assets and no paid services
- portfolio content unchanged
- no force-push or merge

## Recommended next steps

From IMPLEMENTATION_PLAN, in this order:

1. Cut the mount compile stall.
2. Replace the vehicles with realistic CC0 models.
3. Add car-following traffic (IDM).
4. Add audio.
5. Compress the assets.
6. Add streaming.
7. Measure HIGH and ULTRA on a discrete GPU.
