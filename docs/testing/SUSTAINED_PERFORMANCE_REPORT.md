# Sustained performance report

This report answers section 27 of the master prompt: "Investigate the previously reported 18.7 FPS
sustained-performance failure. Do not assume thermal throttling without measurement."

**Machine:** one laptop, the only one tested.

- Intel i7-8550U (1.8 GHz base), Intel UHD 620, Windows 11, power plan Balanced
- Chrome, headless, through playwright-core
- production build (`next build && next start`), auto quality → LOW, 1280 × 720

## The earlier result

The third-pass report (`PERFORMANCE_REPORT.md` §3) recorded 18.7–20.8 FPS on LOW:

- at render scale 0.6
- after a 14 s settle, at the end of a full browser run
- failing the "LOW sustains 30+ FPS once settled" check

It was not explained. The report said it "fits the power-budget drop" seen in 3-minute runs,
but that was not measured for the run. Its metrics file was not committed, and the governor did
not yet record upgrades, so the tier it was running at is not known.

## What was measured in this pass

### Settled FPS in the browser suite

The "LOW sustains 30+ FPS once settled" check takes 180 frames on the plaza after shaders and
streaming have settled, at the end of `npm run test:world`.

| Run (build) | Settled FPS | p95 frame (ms) |
|---|---|---|
| earlier builds in this pass, 3 runs | 32.2, 36.4, 50.9 | 50 ms for the 32.2 run; not kept for the others |
| 8a0d9b2 | 36.6 | 33.5 |
| 8efe9df | 38.5 | 33.3 |
| 1e466c4 | 40.4 | 33.4 |
| final build (with G23 and G24) | 35.1 | 33.2 |

Every run in this pass passed the 30 FPS check. None reproduced 18.7. The p95 of 33.3 ms is two
vsync intervals at 60 Hz: the frames that miss 16.7 ms wait for the next one.

### The 20-cycle play audits

These measure 90-frame samples while driving, and one 180-frame sample at the end
(`docs/audit/LIVE_GAMEPLAY_AUDIT.md`).

| Run | Length | Circuit FPS (8 vehicles) | End of run |
|---|---|---|---|
| after-fix-2 | 147 min | 46.5–59.9 | 59.9 FPS, p95 16.8 ms |
| after-fix-3 | 127 min | 45.3–59.9 | 59.9 FPS, p95 16.8 ms |

After more than two hours of play, LOW ended at 60 FPS in both runs.

### 60-minute fixed view, run 1 (`docs/testing/audit/sustained-60/`)

The run was on build 1e466c4, with `tools/world-sustained-fps.mjs`:

- the plaza at (0, −4), heading 0, 12:30, clear weather
- no input
- a 240-frame sample every minute for 60 minutes

`tools/sample-machine-counters.ps1` logged Windows performance counters every 30 s alongside it.

| Minutes | Tier | Mean FPS | Mean p95 (ms) |
|---|---|---|---|
| 0–9 | LOW | 51.5 | 28.4 |
| 10–19 | LOW | 51.6 | 30.1 |
| 20–29 | LOW | 49.4 | 33.4 |
| 30–31 | **MEDIUM** (the governor stepped up) | 26.0, 32.5 | 116.8, 50.0 |
| 32–39 | LOW | 54.2 | 27.2 |
| 40–49 | LOW | 51.1 | 35.0 |
| 50–60 | LOW | 48.4 | 33.4 |

- **Per-minute FPS:** 26.0–60.4, mean 50.2. The only minute below 30 is minute 30, on MEDIUM.
- **On LOW the lowest minute was 38.6.**
- **The render scale was 1.0 in most minutes.** On LOW it dipped to 0.76–0.92 in 5 minutes; on MEDIUM it fell to 0.65.
- **JS heap:** 56–83 MB for the first 30 minutes. After the MEDIUM excursion it was 128–158 MB,
  flat to the end.
- **GPU resources:** textures 61, programs 60 and geometries 596 until minute 29. After the
  excursion: 258, 196 and 1,021, flat to the end.
- **Page errors:** 2 counted. The tool counted them without keeping the text; it now keeps it.
  They are probably G23, a streamed region disposed mid-compile during the tier switch, which is
  fixed on the final build. This is not confirmed.

Machine counters over the run (124 samples):

| Counter | min | median | p90 | max |
|---|---|---|---|---|
| CPU performance, % of the 1.8 GHz base | 47 | 66 | 84 | 134 |
| Firmware performance limit (`PercentPerformanceLimit`) | 89 | 89 | 89 | 89 |
| CPU utility, % | 12 | 23 | 37 | 69 |
| GPU 3D engine, % | 0 | 98 | 101 | 103 |

- **The GPU's 3D engine was saturated for the whole hour.** The game is GPU-bound on this
  machine at LOW and about 50 FPS.
- **The CPU ran below its base clock most of the time,** with the performance-limit counter
  fixed at 89 %. This is a firmware or power-policy limit. It does not by itself show heat.
- **Temperature could not be read.** The ACPI thermal zone reports "Not supported", and no vendor
  tool is installed.
- **The 0 % GPU readings** coincide with the tier switch and with minute boundaries where the
  counter instance changed. They are a counter artefact, not idle time.

### 60-minute fixed view, run 2 (final build, `docs/testing/audit/sustained-60b/`)

The same view and tools, on the build with G23 and G24 fixed:

| Minutes | Tier | Mean FPS | Mean p95 (ms) | Mean heap (MB) |
|---|---|---|---|---|
| 0–9 | LOW | 54.6 | 25.1 | 63 |
| 10–19 | LOW | 53.5 | 26.7 | 72 |
| 20–29 | LOW | 55.4 | 25.1 | 70 |
| 30–39 | LOW | 52.7 | 26.8 | 76 |
| 40–49 | LOW | 53.8 | 25.1 | 72 |
| 50–60 | LOW | 52.4 | 27.4 | 70 |

- **LOW for all 61 samples, no tier change.** Per-minute FPS was 36.1–60.4, mean 53.7. The three
  minutes below 40 were minute 0 (warm-up, 36.8), 52 (36.1) and 56 (39.3).
- **The render scale was 1.0** except 0.92–0.96 in three minutes.
- **GPU resources were flat after the first two minutes:** 61 textures, 60 programs, 596
  geometries. The JS heap stayed at 57–85 MB.
- **0 page errors.**

Machine counters (118 samples):

| Counter | min | median | p90 | max |
|---|---|---|---|---|
| CPU performance, % of base | 43 | 68 | 79 | 93 |
| Firmware performance limit | 89 | 89 | 89 | 89 |
| CPU utility, % | 10 | 21 | 31 | 50 |
| GPU 3D engine, % | 0 | 99 | 101 | 105 |

This is the same picture as run 1 outside the MEDIUM excursion: a saturated GPU, and a CPU held
below its base clock by a constant firmware limit. The frame rate did not degrade over the hour.

## Finding: the governor stepped up to a tier this GPU cannot sustain (G24, fixed)

On LOW the adaptive governor may climb one tier after 20 s of headroom at full resolution. Its
ceiling was "one tier above the detected one". That ignored `gpuQualityCeiling`, which puts
pre-Xe Intel HD/UHD at LOW because MEDIUM measured 7–15 FPS there.

After 30 minutes the plaza view had that headroom, and the governor moved to MEDIUM. What that
cost:

- 2 minutes at 26–32 FPS, with a p95 up to 117 ms, before it stepped back
- MEDIUM's textures, programs and about 70 MB of heap, kept for the rest of the session

The fix is in `governorCeiling(detected, gpuRenderer)`. A GPU class with a measured ceiling now
caps the climb, and it never goes below the starting tier. Its tests:

- unit tests in `qualityGovernor.test.ts`, including "never steps LOW up on a UHD 620, however
  long it has headroom"
- the browser check "the quality governor stays at LOW on a pre-Xe Intel GPU": ceiling LOW,
  0 upgrades

## Conclusion on the 18.7 FPS result

- **Not reproduced.**
  - In this pass LOW settled at 32.2–50.9 FPS in seven browser-suite runs.
  - On the final build it held 36.1–60.4 FPS per minute for 60 minutes, with no decline over the hour.
  - It ended at 60 FPS after two 2-hour play audits.
  - It held 38.6–60.4 FPS per minute for an hour, except while the governor had moved it to
    MEDIUM.
- **Cause not established.** Two mechanisms were measured on this machine and can explain
  low-FPS episodes:
  1. **The governor's step up to MEDIUM (G24).** It gave 26 FPS here. It is fixed now, but
     whether it happened in the 18.7 run cannot be checked.
  2. **A firmware performance limit that keeps the CPU at a median 66 % of its base clock.**
     With the GPU saturated, this matters less than the GPU's own clock. The GPU clock was not
     readable here.
- **Thermal throttling is not claimed.** No temperature could be measured.

## Not measured

- GPU clock and GPU temperature: no counter was available without vendor tools.
- Any other GPU or machine.
- MEDIUM, HIGH or ULTRA over long runs. On this GPU they are below 30 FPS even in short runs.
- Long runs while driving: the audits mix walking, driving and menus.
