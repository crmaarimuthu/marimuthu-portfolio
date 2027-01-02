# Known limitations / doc-vs-code drift

No open functional bugs identified during initial memory setup (2026-07-21) —
this file tracks limitations-by-design and documentation drift, not a live
issue tracker. Add real bugs here as they're found, with repro + file
reference.

## Open defects from the live play audit (2027-01-02)

Full register with root causes: `docs/audit/ALL_BUGS_AND_ROOT_CAUSES.md`.

- **G21**: one refused bike exit in the after-fix-3 audit (cycle 14); not reproduced by hand. The audit now logs `exitBlocked`/`exitPending`/speed on a refused exit.
- **G22**: with a wall behind the driven vehicle, the squeezed chase boom (`squeezeBoom`) can put the lens at or in the body box (22 samples in 24,128). The minimum boom does not respect the driven body.
- **G8**: LOW at night is still dark (13.5/255).
- **G11**: the earlier 18.7 FPS end-of-run result; cause not established (`docs/testing/SUSTAINED_PERFORMANCE_REPORT.md`).
- The driving model is planar: vehicles sit on and tilt with the terrain visually (`vehicleGround.ts`), but there are no slope forces or suspension.
- **Pitfall**: three 0.185 `compileAsync` throws from a timer when a material is disposed mid-compile; use `compileSafely` (`src/engine/rendering/compileSafely.ts`).

## By-design limitations

- **Only 2 avatar meshes** (Renderpeople free tier) for player + all 10 NPCs
  — differentiated by clothing tint only, one baked animation clip each. See
  `docs/NPC_SYSTEM.md` "Avatar variation".
- **No physics engine** — collision is a bespoke circle-vs-AABB resolver,
  sufficient for a flat single floor; may need revisiting if terrain/vehicle
  physics gets more complex (see `docs/ADR_001_3D_ENGINE_SELECTION.md`).
- **Embedded IDE is 100% simulated** — by design, not a limitation to fix
  (this is a portfolio demo, not a real dev tool). Don't "improve" this into
  real compilation.

## Documentation drift

- `docs/ROADMAP.md` marks Milestone 9 (vehicles & traffic) as NOT STARTED,
  but `src/vehicles/`, `src/world/city/`, and `docs/CITY_WORLD.md` show it's
  already implemented (drivable vehicles, traffic, pedestrians, open city
  block). Same pattern occurred with the animation state machine being
  pulled forward during Milestone 3.
  - **Action if you touch this area**: consider updating `docs/ROADMAP.md`'s
    Milestone 9 entry to DONE (with a note on what's implemented vs. still
    missing, e.g. pedestrian density system specifics) rather than leaving it
    silently stale — but that's a docs/ edit, confirm with the user first
    since it's their milestone tracker.
- `STATUS.md`'s "249/249 tests" figure is from the README's Milestone 5
  snapshot; vehicle/city modules have their own test files
  (`vehiclePhysics.test.ts`, `cityLayout.test.ts`, `pathLoop.test.ts`) not
  reflected in that count. Run `npm run test` for the real number.

## Open issues (2027-01-01, open-world v2, after the third pass)

- **LOW settled FPS** is 18.7–20.8 at the end of the full browser run
  (`tools/world-assert.mjs`, "LOW sustains 30+ FPS once settled", fails).
  16 s after a single teleport it recovers to 38–39. Every teleport is
  followed by 8–10 s of slow frames, the same in `96d322b`. Thermal limits
  are suspected, not shown.
- **Jump mocap check** sampled a max weight of 0.777 once, when frames were
  slow. The 40 ms sampling can miss the peak.
- **MEDIUM KeyS** moved 0.33 m in one run and was not reproduced.
- **MEDIUM late compile**: about 4 programs after ready, a 250–430 ms hitch.
- **Time to playable**: LOW 8–9 s clean and 10–12 s in the suite; MEDIUM 13–23 s.

Fixed in the third pass: transmission glass on props (a second scene
render), the Suspense waterfall for room models, the coffee cart through
the back wall, the H horn having no listener, and the LOW interiors being
black at night.

## Open issues (2026-12-31, open-world v2, after the second pass)

- **Time to playable** is 12–25 s on the UHD 620 (GPU shader compile).
  The main-thread freezes were cut to 1.7–2.0 s.
- **Thermal throttling** on the test laptop makes per-technique costs
  noisy (see PERFORMANCE_REPORT §3).
- ~~Most vehicle types are still Kenney low-poly models.~~ Fixed in the third pass.
- ~~Interiors are bare rooms.~~ Fixed in the third pass.
- **Water flow map** has no visual verification (animated water).
- **Not run:** `tools/city-browser-smoke.mjs` in CI, and HIGH/ULTRA on
  suitable hardware.

Fixed in this pass:

- RWD spin and FWD loss of steering under full throttle (traction control).
- Every lit shader compiled twice (`shadows="percentage"`).
- Noon IBL washout (`skyIrradianceScale`).
- HUD hint box overlapping the location card.
- `TODO_USER_INPUT` shown on the office sign and in dialogue.
- Flaky browser checks for steering, the map and the handbrake.
