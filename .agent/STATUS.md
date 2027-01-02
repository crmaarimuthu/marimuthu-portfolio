# Status

_Last synced: 2027-01-02, branch `feature/aaa-open-world-portfolio-v2`
(pushed, PR #16 open against `main`, not merged; based on `main@54d2925`)._

## Quality gate (2027-01-02, reconstruction pass: master prompt Phases 0–1)

- `npm run lint`, `npm run typecheck`, `npm run build`: **passing**.
- `npm run test`: **560/560 tests, 70 files**.
- `npm run test:world` (`CITY_URL=http://127.0.0.1:3000/city` against `next start -p 3000`):
  **48/48, 1 skipped** (GPU particles need MEDIUM). LOW settled 35.1–40.4 FPS in the last runs.
- Live play audits: `docs/testing/audit/{baseline,after-fix-2,after-fix-3}` (16, 147, 127 min);
  after-fix-3 279/313 steps, 130/160 vehicle entries. Not yet re-run on the final build.
- 60-minute fixed-view FPS runs: `docs/testing/audit/sustained-60{,b}` with machine counters.
- Done: Phase 0 (audit) and Phase 1 (visibility, lifecycle, camera); defects G12–G24 fixed except
  G21/G22 (open). **Phases 2–15 (8 km world, districts, buildings, streaming) not started.**
- Evidence and status: `docs/FINAL_DELIVERY_REPORT.md` "Reconstruction pass",
  `docs/testing/FINAL_ACCEPTANCE_REPORT.md`, `docs/audit/MASTER_PROMPT_COMPLIANCE_MATRIX.md`.

## Quality gate (2027-01-01, PR head, third pass)

- `npm run lint` (0 warnings), `npm run typecheck`, `npm run build`: **passing**.
- `npm run test`: **473/473 tests passing, 60 files**.
- `npm run test:world` (start `npx next start -p 3100` first; real Chrome
  on the UHD 620):
  - auto → LOW, final run: **31/33, 1 skipped**. Fails: "LOW sustains 30+
    FPS once settled" (18.7 FPS at the end of the run, unexplained) and the
    jump-mocap weight (0.777; passed in the 3 earlier runs).
  - `QUALITY=MEDIUM`: **33/33** (one earlier run 32/33, KeyS, not reproduced).
  - Coverage adds: all vehicle types realistic, six mocap checks, interior
    shell and furniture streaming, horn and pedestrian startle, settled FPS.
- Third pass done: vinish.dev vehicles for every type, CMU run/jump/crouch
  mocap, PBR interiors with ceilings, lights and accessible entrances,
  shader compile overlapped with uploads (LOW ready 8–9 s clean),
  pedestrian threat evasion, traffic honks, working horn.
- Not done: city chunk streaming; no new rendering technique (the matrix is
  still 31 V, 5 P, 1 I, 1 N in `docs/architecture/RENDERING_PIPELINE.md`).
- Evidence: `docs/testing/{TEST_REPORT,PERFORMANCE_REPORT,VISUAL_COMPARISON}.md`
  ("Third pass" sections) and `docs/testing/screenshots/v5*/`. Per-requirement
  status: `docs/implementation/IMPLEMENTATION_STATUS.md`. Summary:
  `docs/FINAL_DELIVERY_REPORT.md`.

## Older status (before this branch, kept for history)

### Quality gate (2026-07-21)

- `npm run lint` — **passing** (verified 2026-07-21, after installing Node.js
  v24.18.0/npm 11.16.0 via winget on this machine — it had none before).
- `npm run typecheck` — **passing**, same run.
- `npm run test` — **288/288 tests passing (38 suites)**, same run.
- `npm run build` (`next build`, Turbopack) — **passing**, both `/` and
  `/city` statically generated. Confirmed via the built HTML that the
  three.js/postprocessing chunk used by the new hero 3D scene is excluded
  from `/`'s initial script list (only loads once `Hero3D` actually mounts
  the canvas).
- **Not verified**: no real browser/Lighthouse run was possible in this
  environment (no headless Chrome / dev server check). The hero 3D scene,
  animations, and all new interactions are unverified visually — run
  `npm run dev` and eyeball it, and run Lighthouse before trusting the
  "95+" performance target from the original brief.

This section now reflects a real run, not a stale snapshot — but re-run
before trusting it for a deploy, per usual.

## Milestone status

DONE: 1, 3, 4, 5, plus vehicles/city-block (M9 scope) and portfolio content data layer (M6 data prep) ahead of schedule.
NOT STARTED: 2 (avatar/GLB), 6 (in-world content display), 7 (map/city-zone streaming), 8 (home/day-night), 10 (production hardening).
Full breakdown: [FEATURES.md](FEATURES.md).

## Recent activity (from git log + uncommitted work)

- (uncommitted) AAA cinematic 3D upgrade of `/`: real user identity/specialization
  content, Tailwind v4 + Framer Motion + GSAP/ScrollTrigger + Lenis + R3F
  hero scene with bloom, 8-category hex skill grid, GTA-style mission
  loading screen. See CHANGELOG for full detail.
- `updated 3d city` — city world / vehicle work
- `updated portfolio`
- Typed portfolio content data layer added (M6 prep)
- Mouse/touch look + camera-relative movement, key auto-repeat fix
- Real human avatars replacing capsule placeholders
- NPCs/navigation/teams/safety work (M5)
- Embedded simulation work (M4), Vercel deploy fix
- Office build-out (M3)

## Known drift

`docs/ROADMAP.md` hasn't been updated to reflect that vehicles/city (M9) and
real avatars are already implemented — see [BUGS.md](BUGS.md). Not a code
bug, just a documentation lag; flag it if you're about to make a milestone-
sequencing decision based on ROADMAP.md alone.
