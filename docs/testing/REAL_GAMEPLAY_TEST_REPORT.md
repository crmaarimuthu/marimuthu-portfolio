# Real gameplay test report

Section 29 of the master prompt asks for real gameplay sessions of 5, 15, 30 and 60 minutes.

## What was run

- **Three continuous played sessions.** `tools/world-play-audit.mjs` plays the production
  build with real keyboard and mouse input: pointer lock, WASD, Shift, Alt, Space, C, V, E and
  H, and mouse look. See `docs/audit/LIVE_GAMEPLAY_AUDIT.md`.
- **Two 60-minute runs at a fixed view with no input.** `tools/world-sustained-fps.mjs`; see
  `SUSTAINED_PERFORMANCE_REPORT.md`.

No separate 5-, 15- and 30-minute sessions were started. Instead, the tables below read each
played session at the 5, 15, 30, 60 and 120-minute marks, from the timestamps of its steps and
anomalies. The sessions are continuous, so each mark is the state after that much unbroken
play.

All runs were on one laptop (Intel UHD 620, auto → LOW), in headless Chrome, a bot at the
controls. A person did not play these sessions.

| Session | Build | Length | What it covers |
|---|---|---|---|
| baseline | before this pass | 16 min | the full route once: 1 cycle per vehicle |
| after-fix-2 | 8a0d9b2 | 147 min | the full route with 20 enter/drive/exit cycles per vehicle |
| after-fix-3 | 8efe9df | 127 min | the same, with G12–G16 fixed |
| sustained-60 | 1e466c4 | 60 min | fixed view, no input |
| sustained-60b | final build | 60 min | fixed view, no input |

## State at each mark

**Steps** counts passed steps over steps run so far. **Entries** counts vehicle entries that
succeeded. **Anomalies** counts flagged visibility samples (0.3 s apart).

### baseline

| Mark | Steps | Where | Entries | Anomalies | Main kinds |
|---|---|---|---|---|---|
| 5 min | 20 / 23 | driving the taxi | 3 | 659 | no-visible-driver 474, player-off-screen 60, camera too close 55, camera inside player 34 |
| 15 min | 31 / 37 | the beach | 7 | 1,545 | no-visible-driver 1,230, player-off-screen 101, camera too close 94, camera inside player 69 |

### after-fix-2

| Mark | Steps | Where | Entries | Anomalies | Main kinds |
|---|---|---|---|---|---|
| 5 min | 25 / 25 | the SUV, cycle 0 | 4 | 9 | vehicle occluded 6, player occluded 3 |
| 15 min | 45 / 45 | the van, cycle 1 | 14 | 37 | vehicle occluded 24, player occluded 11 |
| 30 min | 68 / 76 | my car, cycle 4 | 25 | 65 | vehicle occluded 35, player occluded 28 |
| 60 min | 122 / 141 | the truck, cycle 8 | 52 | 185 | vehicle occluded 108, player occluded 70 |
| 120 min | 198 / 242 | the van, cycle 16 | 90 | 903 | vehicle occluded 723: mostly the terrain, G16 |

### after-fix-3

| Mark | Steps | Where | Entries | Anomalies | Main kinds |
|---|---|---|---|---|---|
| 5 min | 24 / 24 | the taxi, cycle 0 | 3 | 29 | vehicle occluded 22, player occluded 5 |
| 15 min | 45 / 45 | the van, cycle 1 | 14 | 51 | vehicle occluded 30, player occluded 13, camera inside vehicle 3 |
| 30 min | 82 / 82 | the delivery truck, cycle 3 | 32 | 78 | vehicle occluded 51, player occluded 17, camera inside vehicle 5 |
| 60 min | 153 / 180 | the police car, cycle 11 | 69 | 108 | vehicle occluded 59, player occluded 29, camera inside vehicle 12 |
| 120 min | 263 / 297 | the taxi, cycle 19 | 125 | 214 | vehicle occluded 97, player occluded 75, camera inside vehicle 21, player hidden 8 |

In after-fix-3 every step passed for the first 30 minutes. The first failure is at 41.4
minutes: the delivery truck stuck at the city edge (G19 and G20).

## What the sessions show

- **The baseline failed within 5 minutes.** The driver was never visible, and the camera went
  inside the player.
- **Both later sessions play through the first 30 minutes** with only real line-of-sight
  occlusions: street trees, pedestrians and the terrain. after-fix-2 passed 68 of 76 steps by
  then, and after-fix-3 passed all 82.
- **No slowdown was seen over time.** FPS at the end of both two-hour sessions was 59.9, p95
  16.8 ms, at the same plaza view used for the fixed-view runs.
- **The failures after 30 minutes are state left behind by earlier cycles,** not degradation
  over time:
  - vehicles parked where the last cycle ended
  - a player left in a vehicle (G19, G20, G21, T17)
  - the bot's stuck walks (T9, T14)
- **Page errors:** 28 in after-fix-2 (G12) and 2 in after-fix-3 (G23). Both defects are fixed.

## Defects found by the sessions

G12–G16 and G19–G24 in `docs/audit/ALL_BUGS_AND_ROOT_CAUSES.md` were found by these sessions.
Two remain open: G21, a refused bike exit that was not reproduced, and G22, the camera at the
vehicle body with a squeezed boom.

## Limits

- **A bot is not a player.** It does not judge how the game looks or feels. Frames were checked
  by eye only where a report says so.
- **One machine, LOW only.**
- **No session was run on the final build with all fixes.** G19–G24 are verified by unit tests,
  the browser suite and the second 60-minute fixed-view run.
