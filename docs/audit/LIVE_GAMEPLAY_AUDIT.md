# Live gameplay audit

This report covers three runs of `tools/world-play-audit.mjs` against the production build:
the baseline, after-fix-2 and after-fix-3. Each run plays the game with real input in headless
Chrome on the test machine (Intel UHD 620, auto quality → LOW):

- keyboard through `page.keyboard`
- the mouse with pointer lock on the canvas
- no debug shortcuts, except a recovery teleport when the bot's walk gets stuck (counted below)

Every 0.3 s it samples what the camera sees, using `window.__WORLD_DEBUG__.visibility`.
`docs/testing/VEHICLE_VISIBILITY_REPORT.md` defines the probe. Defect numbers (G…, T…) refer to
`ALL_BUGS_AND_ROOT_CAUSES.md`.

## The runs

| Run | Build | When (UTC) | Length | Samples | Cycles per vehicle |
|---|---|---|---|---|---|
| `baseline` | before this pass | 2027-01-01 21:06 | 976 s (16 min) | 2,065 | 1 |
| `after-fix-2` | 8a0d9b2 (lifecycle, G1–G11 fixes) | 2027-01-01 22:39 | 8,838 s (147 min) | 28,550 | 20 |
| `after-fix-3` | 8efe9df (G12–G16 fixed) | 2027-01-02 01:41 | 7,621 s (127 min) | 24,128 | 20 |

An intermediate run, `after-fix-1`, was stopped after about 11 minutes and is not compared here.

What each run does:

1. Opens the portfolio and clicks through into the city.
2. Walks in 8 directions; runs, sprints, Alt-walks, jumps and crouches.
3. Turns the camera 360° with the mouse, and switches to first person.
4. For each of the 8 vehicles:
   - walks to the driver's door and presses E
   - drives forward and in reverse, turns left and right
   - cycles the cameras with V, brakes and uses the handbrake, sounds the horn
   - stops and presses E
5. Drives one road circuit per vehicle in the first cycle.
6. Walks into three interiors, to the beach and into the forest.

The report, the log and the anomaly frames are in `docs/testing/audit/<run>/`.

## Steps

| | baseline | after-fix-2 | after-fix-3 |
|---|---|---|---|
| Steps passed | 32 / 38 | 227 / 285 | 279 / 313 |
| On-foot, interior, beach and forest steps | 20 / 23 (sprint, Alt-walk and crouch failed: T3) | 23 / 23 | 23 / 23 |
| Vehicle enter/exit steps | 12 / 15 | 204 / 262 | 256 / 290 |

The step count grows with the entries that succeed: each entry adds an exit step.

### Entries and exits per vehicle (20 cycles)

| Vehicle | after-fix-2 entries | after-fix-3 entries | after-fix-3 exits | after-fix-3 failures |
|---|---|---|---|---|
| my-car | 10 (the other 10 got into my-bike: G13) | 16 | 16 | enter in cycles 6–9 |
| my-bike | 19 | 16 | 15 | enter 6–9; exit 14 (G21) |
| street-taxi | 19 | 15 | 15 | enter 6–9, 14 |
| street-suv | 20 | 16 | 16 | enter 6–8, 14 |
| street-police | 18 | 16 | 16 | enter 6–8, 14 |
| street-van | 14 | 16 | 16 | enter 6–8, 14 |
| street-truck | 1 (G13) | 16 | 16 | enter 6–8, 14 |
| street-delivery | 1 (G13) | 19 | 16 | exit 5–7 (G19, G20); enter 14 |
| **Total** | **102 / 160** | **130 / 160** | **126** | |

Nearly all after-fix-3 failures come from three stuck exits:

- **The delivery truck, cycle 5.** The truck was driven into the west city edge. It stayed
  there, reporting 17 m/s (G19), and once stopped had no room to get out (G20). The player
  stayed in it until cycle 8, so every entry in cycles 6–8 failed with
  `drivingId: street-delivery`.
- **The SUV, cycle 9 (a tool defect, T17).** The bot's walk to my car got stuck beside the SUV,
  and E rightly entered the nearest vehicle, the SUV. The bot's recovery then pressed E and
  waited only 0.6 s, less than the animated exit, so the next two entries started with the
  player still in the SUV.
- **The bike, cycle 14 (G21, not reproduced).** The exit failed, and the next five entries
  failed with `drivingId: my-bike`.

G19 and G20 are fixed in 1e466c4. The browser suite now drives the truck into the west edge and
gets out. A new 20-cycle run on that build has not been made.

### Bot findings

| Finding | baseline | after-fix-2 | after-fix-3 |
|---|---|---|---|
| `walk-stuck` (the bot's straight walk to a door hit something) | 1 | 78 | 33 |
| `recovery-teleport` (after two stuck walks) | 1 | 90 | 39 |
| `drive-timeout` (a road-circuit leg not reached in 30 s) | 5 | 6 | 8 |

- **The walk and teleport counts fell after T9.** The bot now stands beside the vehicle's
  live pose and tries the other flank. The rest are walks across the city from where the
  last cycle ended. A recovery teleport puts the player 1 m beside the door, so the entry
  that follows does not test the approach walk.
- **Road circuits: 2 of 8 completed in after-fix-2, 0 of 8 in after-fix-3** (7 of 72 legs).
  The bot steers straight at each waypoint from the parking spot, into parked cars and
  buildings, and the driving code did not change between the two runs (T14). These numbers
  describe the bot, not the driving. Steering, braking and the handbrake are asserted by the
  browser suite.

## Anomalies

Counted per 0.3 s sample, with the rate per 1,000 samples in brackets.

| Kind | baseline | after-fix-2 | after-fix-3 |
|---|---|---|---|
| `no-visible-driver` (driving, no driver mesh visible) | 1,230 (596) | 0 | 0 |
| `camera-inside-player` | 69 (33.4) | 0 | 0 |
| `camera-too-close-to-player` (< 0.6 m) | 94 (45.5) | 0 | 0 |
| `player-off-screen` | 102 (49.4) | 3 (0.11) | 1 (0.04) |
| `player-hidden` (on foot, no mesh visible) | 0 | 0 | 8 (0.33), one occurrence (T15) |
| `player-occluded-by` | 12 (5.8) | 186 (6.5) | 93 (3.9) |
| `vehicle-occluded-by` | 38 (18.4) | 1,002 (35.1) | 99 (4.1) |
| `vehicle-off-screen` | 0 | 3 (0.11) | 13 (0.54) (T16) |
| `camera-inside-vehicle` | 1 (0.5) | 10 (0.35) | 22 (0.91) (G22) |
| `driver-not-in-vehicle` | — | 11 (0.39) | 0 |

The probe changed between runs, so the rates are indicative:

- T1 (after the baseline): posed skinned-mesh bounds.
- T10 (after after-fix-2): the vehicle box is tested in the vehicle's own frame.
- T11 (after after-fix-2): the driver check runs only while DRIVING.

What the counts show:

- **The baseline's main defects are gone in both later runs.** There is no hidden driver
  (G1), no camera inside or too close to the player (G3), and the player is no longer off
  screen after getting out (G4).
- **`vehicle-occluded-by` fell from 1,002 to 99.** 904 of the 1,002 were the terrain:
  vehicles drawn at y = 0 on the east-edge hills (G16). In after-fix-3 the terrain accounts
  for 15.
- **The remaining occluders are real lines of sight from a chase camera:**

  | Occluder | Samples |
  |---|---|
  | a walking pedestrian | 41 |
  | street trees | 29 |
  | the terrain | 15 |
  | unnamed meshes | 11 |
  | buildings | 2 |

  `player-occluded-by` is mostly vehicle bodies: the player is probed while sitting in, or
  standing beside, a car.
- **`camera-inside-vehicle` is G22, still open.** The frames show two causes:
  - once, the camera inside the delivery truck's cargo box while G19 had the truck pinned
    at the edge
  - otherwise, a wall behind the vehicle squeezing the boom until the lens reaches the rear
    bumper
- **`vehicle-off-screen`: the frames kept show the vehicle on screen** (T16).
- **`player-hidden`: 8 consecutive samples on foot in cycle 14** (T15). The only code that
  hides the on-foot player is first person.

## Console errors and frame rate

| | baseline | after-fix-2 | after-fix-3 |
|---|---|---|---|
| Page errors | 23 | 28 (list capped; G12) | 2 (G23) |
| Time to world ready | 6.0 s | 7.2 s | 8.4 s |
| FPS at the end (fixed sample) | 36.3, p95 133.6 ms | 59.9, p95 16.8 ms | 59.9, p95 16.8 ms |
| Circuit FPS (8 vehicles) | — | 46.5–59.9, median 59.9 | 45.3–59.9, median 56.8 |

- **G12 caused the after-fix-2 errors:** the portfolio hero animation, about 57 a second
  while the home page was open.
- **G23 caused the two after-fix-3 errors:** an interior unmounted while its shaders
  compiled. Both are fixed.
- **The circuit FPS values are from 90-frame samples** while driving.
- **The end-of-run FPS is one 180-frame sample** on the plaza. It does not stand for the
  whole run; `docs/testing/SUSTAINED_PERFORMANCE_REPORT.md` covers sustained frame rate.

## What the audit does not cover

- It plays with a bot, not a person. The bot does not judge how anything looks: the frames
  were checked by eye only where this report says so.
- One machine and one GPU, at LOW quality.
- One road circuit per vehicle, and the bot fails most of it (T14).
- G19–G23 were found by after-fix-3 and fixed afterwards. They are verified by unit tests and
  the browser suite, not by another 20-cycle run.
