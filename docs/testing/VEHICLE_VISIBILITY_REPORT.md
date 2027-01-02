# Vehicle and player visibility report

Defect numbers refer to `docs/audit/ALL_BUGS_AND_ROOT_CAUSES.md`. Lifecycle design:
`docs/architecture/VEHICLE_LIFECYCLE.md`.

## Test set-up

- **Machine:** Intel UHD 620 (auto → LOW), headless Chrome, production build (`next build && next start`).

## What "visible" means here

`window.__WORLD_DEBUG__.visibility(names)` (in `WorldDebugBridge.tsx`) reports what the camera
actually sees of a named object:

- whether any of its meshes is visible
- its world bounding box:
  - visible meshes only
  - skinned meshes use the posed bounds (`SkinnedMesh.computeBoundingBox()`), not the bind pose
- whether the box intersects the view frustum
- whether the camera is inside the box
- its projected centre and whether that is on screen
- screen coverage
- the nearest opaque mesh between the camera and its centre, with the parent chain and the
  distance

The checks below use these fields.

## Before and after, per vehicle (seat shots)

- **Before:** `seats-v2`, the first lifecycle build, 2027-01-01 21:30.
- **After:** `seats-v3`, the final build, 2027-01-01 22:34.

In both, the player walks to the driver's door, presses E, drives (W then W+A) and presses E
again while still rolling.

| Vehicle | Before: driver seen while driving | Before: player on screen after exit | After: driver seen while driving | After: hand / foot IK error (m) | After: E → on foot (ms) | After: player on screen after exit | After: clear boom after exit |
|---|---|---|---|---|---|---|---|
| my-car (concept) | yes | no (camera 1.17 m) | yes | 0 / 0 | 1947 | yes (4.41 m) | 1.00 |
| my-bike | yes | yes (4.37 m) | yes | 0 / 0 | 920 | yes (4.32 m) | 1.00 |
| street-taxi | yes | no (1.16 m) | yes | 0 / 0 | 1849 | yes (4.36 m) | 1.00 |
| street-suv | yes | no (1.07 m) | yes | 0 / 0 | 1447 | yes (4.41 m) | 1.00 |
| street-police | yes | yes (4.40 m) | yes | 0 / 0 | 1908 | yes (4.32 m) | 1.00 |
| street-van | yes | no (1.05 m) | yes | 0 / 0 | 1824 | yes (4.27 m) | 1.00 |
| street-truck | yes | no (1.17 m) | yes | 0 / 0 | 2021 | yes (4.32 m) | 1.00 |
| street-delivery | yes | not reached: E was ignored at speed (G5) | yes | 0 / 0 | 1948 | yes (4.45 m) | 1.00 |

Both runs had 0 console errors.

- **"Before" already had the seated driver.** The build before the lifecycle hid the player
  while driving. In the baseline play audit, all 1,230 driving samples were `no-visible-driver`
  (G1).
- **The delivery truck's "before" exit never happened.** E arrived while the truck was still
  moving and was silently ignored. It kept the chase camera with the player 30 m away.
- **The E → on-foot time includes braking from speed.** It covers the brake to a stop, the door,
  standing up and the walk out.

## Browser suite (`npm run test:world`, final build)

| Check | Result |
|---|---|
| driver visible and on screen when seated | PASS (visible, on screen, camera not inside) |
| driver visible and on screen while driving | PASS |
| camera outside the driven vehicle | PASS |
| seated hands and feet reach their targets (< 6 cm) | PASS (0 / 0 / 0 / 0 m; shoulders 0.46 m from the wheel, arm 0.525 m) |
| exit runs EXITING then ON_FOOT | PASS (DRIVING > EXITING > ON_FOOT) |
| player on screen after getting out, camera not inside | PASS |
| lifecycle counted one entry and one exit | PASS |

All 40 of 40 checks pass, with 1 skipped for the label. The run had no console errors, and LOW
settled at 36.6 FPS.

## After the 20-cycle audit fixes (seats-v4, build with G12–G16 fixed)

The 20-cycle audit (after-fix-2) found four more defects: entry reach (G13), the walk through
the body (G14), the hood camera inside the body (G15) and vehicles sunk into the ground (G16).
seats-v4 repeats the seat shots with those fixes and adds a hood-camera frame per vehicle.

| Vehicle | Hand / foot IK error (m) | E → on foot (ms) | Player on screen after exit | Clear boom after exit | Hood lens height (m) | Hood frame |
|---|---|---|---|---|---|---|
| my-car (concept) | 0 / 0 | 1533 | yes (4.41 m) | 1.00 | 1.36 | above the bonnet |
| my-bike | 0 / 0 | 1454 | yes (4.28 m) | 1.00 | 1.22 (default rig) | over the tank |
| street-taxi | 0 / 0 | 1764 | yes (4.38 m) | 1.00 | 1.32 | above the bonnet |
| street-suv | 0 / 0 | 1799 | yes (4.32 m) | 1.00 | 1.47 | above the bonnet (was inside the cabin) |
| street-police | 0 / 0 | 1878 | yes (4.37 m) | 1.00 | 1.33 | above the bonnet (was inside the cabin) |
| street-van | 0 / 0 | 1930 | yes (4.28 m) | 1.00 | 1.69 | clear view; the steep nose is below the frame |
| street-truck | 0 / 0 | 1688 | yes (4.41 m) | 1.00 | 1.54 | above the bonnet |
| street-delivery | 0 / 0 | 1306 | yes (4.43 m) | 1.00 | 1.84 | outside the windscreen (was inside the body) |

The run had 0 console errors. The "Hood frame" column is what the `seat-<id>-hood.jpg` frame
shows, checked by eye.

Browser suite on this build: 44 of 44 checks pass (1 skipped). The new checks are:

| Check | Result |
|---|---|
| E at a long truck's tailgate gets in (reach to the body) | PASS: delivery truck, start 4.32 m from its centre |
| the walk to the door goes round the body, not through it | PASS: min gap 0.29 m to the body |
| and gets out again | PASS |
| portfolio page has no console errors | PASS: 0 in 8 s (G12 gave about 57 a second) |

Vehicles on the terrain (`tools/world-ground-check.mjs`, `docs/testing/screenshots/ground-v1`):

| Spot | Ground (m) | Body bottom (m) | Vehicle occluded by |
|---|---|---|---|
| plateau (30, 2) | 0.00 | −0.01 | nothing |
| east-edge hills (156, 20) | 0.52 | 0.31 | nothing |
| east-edge hills, across the slope (156, −30) | 0.46 | 0.22 | nothing |
| beach (−60, 116) | −0.36 | −0.44 | nothing |
| beach, downhill (−40, 114) | −0.24 | −0.35 | nothing |

"Body bottom" is the bottom of the world box, which includes the tyres' contact patch and the
pitched/rolled body, so it sits a little below the ground height at the centre.

## Final build (G19–G24 fixed)

The 20-cycle audit after-fix-3 found the player left in the delivery truck at the west city edge
(G19, G20).

Browser suite on the final build: 48 of 48 checks pass, with 1 skipped. The checks added since the
table above are:

| Check | Result |
|---|---|
| the city edge stops a truck driven into it (no phantom speed) | PASS: −0.01 m/s while pushing at full throttle, 0 at rest |
| the truck's whole body stays inside the city edge | PASS: centre at x = −154.68, nose at −158.00 |
| E gets the driver out at the city edge | PASS: ON_FOOT, `exitBlocked` false |
| the quality governor stays at LOW on a pre-Xe Intel GPU | PASS: ceiling LOW, 0 upgrades |

## Long play audit

The 20-cycle audit per vehicle is in `docs/audit/LIVE_GAMEPLAY_AUDIT.md`, with the anomaly
counts before and after.

## Screenshots

`docs/testing/screenshots/seats-v3/`:

- `seat-<id>-entering.jpg`: door open, mid-entry
- `seat-<id>-side.jpg`: seated, through the window
- `seat-<id>-chase.jpg`: driving
- `seat-<id>-exited.jpg`: after getting out

The same names in `seats-v2/` show the earlier build.
