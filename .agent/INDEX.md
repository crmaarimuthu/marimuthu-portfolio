# .agent/ — Project Memory Index

This folder is a **thin, always-current memory layer** for coding agents working
in this repo. It summarizes and links out to the real documentation in
[`../docs/`](../docs/) and [`../README.md`](../README.md) rather than duplicating it —
`docs/` remains the authoritative source for architecture and system design.

| File | Purpose |
|---|---|
| [PROJECT_MEMORY.md](PROJECT_MEMORY.md) | Top-level orientation: what this project is, stack, entry points |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Module map + pointers into `docs/*_SYSTEM.md` |
| [FEATURES.md](FEATURES.md) | Completed vs. pending features (milestone summary) |
| [API.md](API.md) | API surface (none — static client-only app) |
| [DATABASE.md](DATABASE.md) | Persistence model (none — client state only) |
| [STATUS.md](STATUS.md) | Current build/test status, active milestone, last known-good commit |
| [TODO.md](TODO.md) | Outstanding work: unstarted milestones, `TODO_USER_INPUT` placeholders |
| [BUGS.md](BUGS.md) | Known limitations / doc-vs-code drift to watch for |
| [CHANGELOG.md](CHANGELOG.md) | Rolling log of notable changes made via agent sessions |

**Open-world (`/city`) v2 docs.** Read these first for any world, rendering,
controls or performance task:

| Doc | Purpose |
|---|---|
| `../docs/architecture/` | WORLD_ARCHITECTURE, RENDERING_PIPELINE, PHYSICS_AND_CONTROLS, ASSET_PIPELINE, NPC_AND_TRAFFIC_AI |
| `../docs/implementation/IMPLEMENTATION_STATUS.md` | Every requirement, with its status and evidence |
| `../docs/testing/` | TEST_REPORT, PERFORMANCE_REPORT, VISUAL_COMPARISON (+ `perf/`, `screenshots/`) |
| `../tools/world-*.mjs` | Browser capture, asserts and cost tools. Run `npm run test:world` against `next start -p 3100` (or set `CITY_URL`). |
| `../docs/audit/` | ALL_BUGS_AND_ROOT_CAUSES (G1–G23, T1–T17), LIVE_GAMEPLAY_AUDIT (baseline vs after-fix-2 vs after-fix-3), MASTER_PROMPT_COMPLIANCE_MATRIX (built from `tools/compliance/matrix.mjs` by `tools/build-compliance-matrix.mjs`) |
| `../docs/architecture/` (reconstruction) | WORLD_RECONSTRUCTION (gap to the 8 km world and a plan), CITY_DISTRICT_ARCHITECTURE, BUILDING_ARCHITECTURE, WORLD_STREAMING, VEHICLE_LIFECYCLE, VEHICLE_PHYSICS, MOTORCYCLE_PHYSICS |
| `../docs/testing/` (reconstruction) | COMPLETE_TEST_CASE_MATRIX (TC-01..40), VEHICLE_VISIBILITY_REPORT, VISUAL_REGRESSION_REPORT, REAL_GAMEPLAY_TEST_REPORT, SUSTAINED_PERFORMANCE_REPORT, FINAL_ACCEPTANCE_REPORT |
| Long-run tools | `tools/world-play-audit.mjs` (20-cycle live audit, ~2–2.5 h, `ENTER_CYCLES`), `tools/world-seat-shots.mjs`, `tools/world-ground-check.mjs`, `tools/world-sustained-fps.mjs` (`MINUTES`), `tools/sample-machine-counters.ps1`, `tools/visual-diff.mjs`, `tools/measure-vehicle-anchors.mjs` |

## How to use this memory (for agents)

- **New feature request** → read PROJECT_MEMORY.md + ARCHITECTURE.md, find the
  relevant module row, open only the linked `docs/*.md` file(s) and the
  source files under that module. Don't re-read the whole repo.
- **Bug report** → check BUGS.md first, then the relevant `docs/*_SYSTEM.md`.
- **After finishing work** → update STATUS.md, TODO.md/FEATURES.md if scope
  changed, append a line to CHANGELOG.md. Do not touch `docs/` unless the
  change actually alters that system's design (then update the specific
  `docs/*.md` file directly — that's still the source of truth).
- Full quality gate before considering work done: `npm run lint && npm run
  typecheck && npm run test && npm run build` (see README.md "Git workflow").
