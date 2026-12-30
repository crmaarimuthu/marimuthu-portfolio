# Visual comparison

All images were captured by `tools/world-capture.mjs` from the production
build, in Chrome on an Intel UHD 620 at 1600×900.

| Folder | Build | Quality |
|---|---|---|
| `screenshots/baseline/` | `main@54d2925` | HIGH (auto) |
| `screenshots/baseline-low/` | `main@54d2925` | LOW |
| `screenshots/upgraded/` | this branch | auto → LOW on this GPU |
| `screenshots/upgraded-medium/` | this branch | MEDIUM (forced) |

The upgraded screenshots of the spawn and driving views were captured
after the facade, exposure and draw-order fixes. Morning, sunset, night
and rain images come from the same runs.

## Side by side

| View | Baseline | Upgraded | What changed (observed) |
|---|---|---|---|
| Spawn | `baseline/01-spawn.jpg` | `upgraded/01-spawn.jpg`, `upgraded-medium/01-spawn.jpg` | Kenney cartoon blocks are replaced by procedural facades with window grids, frames, storefront glazing and sign bands. Scanned asphalt has cracks, kerbed concrete paving, yellow centre dashes, edge lines. Lamp posts with cantilever arms. Trees are procedural with leaf cards. MEDIUM adds shadows and bloom. |
| Hold D | `baseline/02-hold-D.jpg` | `upgraded/02-hold-D.jpg` | Baseline: the player moves screen-**left**, which is the bug. Upgraded: the player moves screen-right (verified numerically, see TEST_REPORT). |
| Golden hour 18:06 | none | `upgraded-medium/07-sunset.jpg` | Low warm sun, long shadows, facades in shade, lamp heads lighting up. Reads dark; the twilight fill is tuned conservatively. |
| Night 22:30 | none | `upgraded-medium/08-night.jpg`, `upgraded/08-night.jpg` | Randomly lit windows (warm and cool), glowing sign bands, HDR lamp heads with bloom (MEDIUM). |
| Rain | none | `upgraded/09-rain.jpg` | GPU rain streaks, fog closing in, darker wet surfaces. Puddles need longer soaking than the 4 s capture. |
| Driving | none (baseline had no drive scenario) | `upgraded/10-drive-steer-right.jpg` | Speedometer, minimap with waypoint distance, MAP/MENU buttons. Hills and mountains on the horizon. Bark-textured trunks, gable-roof brick houses. |
| Pause menu | none (did not exist) | `upgraded/12-pause-menu.jpg` | Rebindable controls list with Camera, Graphics and World tabs. |
| Map | none (did not exist) | `upgraded/13-map-waypoint.jpg` | North-up district map with beach and sea, player arrow, waypoint ring. |

## Honest assessment

- **Better than the baseline:** physically based surfaces with real scans,
  time of day, weather, lighting consistency (IBL from the live sky),
  draw-call efficiency, and correct controls.
- **Still clearly not photoreal:**
  - The Kenney vehicles remain toy-like (pastel atlas colours under a clear
    coat).
  - Facades are flat boxes with painted-on depth: no window recesses,
    balconies or parallax mapping.
  - The leaf-card canopy looks dense but stylised.
  - The concrete scan used for facades reads as terrazzo up close.
  - There is no real reflection of the street in glass, only the sky IBL.
- The ocean is implemented, but no screenshot shows it, because none of
  the capture viewpoints faces the coast. Its look is therefore **not
  visually verified**.
- No claim of parity with commercial open-world games is made or
  supported by these images.
