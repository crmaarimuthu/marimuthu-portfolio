# Visual regression report: reconstruction pass (Phases 0 and 1)

Machine: Intel UHD 620 (auto → LOW), headless Chrome, production build. Every frame referred
to here is committed under `docs/testing/`.

## Method

- **By eye.** Each frame pair named below was opened and compared; the finding is what the frame
  shows.
- **Pixel difference** (`tools/visual-diff.mjs`, added in this pass):
  - Frames are reduced to 320 × 180 grey and compared per pixel.
  - It reports the mean absolute difference (0–255) and the share of pixels that changed by more
    than 24 levels.
  - Live frames always differ: traffic, pedestrians, water, rain and the camera's settling all
    move. The diff flags large changes for a look. It is **not** a pass/fail gate, and no
    threshold was set.

## 1. Browser-suite frames, before and after this session's fixes

`docs/testing/screenshots/upgraded/`, captured by `npm run test:world` at commit 8a0d9b2 and
again on the final build. Data: `upgraded/visual-diff-vs-8a0d9b2.json`.

| Frame | Mean diff | Changed | What differs (checked by eye where large) |
|---|---|---|---|
| 01-spawn | 0.4 | 0.0 % | nothing |
| 02–05 hold D/A/W/S | 5.5–8.9 | 4.4–8.6 % | pedestrians and traffic moved |
| 06-morning, 07-sunset, 08-night | 6.3–10.6 | 7.0–11.6 % | the same; night luminance 18.2 → 18.3 |
| 09-rain | 16.4 | 14.7 % | rain streaks and splashes are random |
| 10-drive-steer-right | 15.0 | 13.9 % | traffic, steering timing |
| **11-drive-stop** | **72.2** | **85.8 %** | The same spot and car pose. The 8a0d9b2 frame caught the sky and ground over-bright just after the rain step; the new one shows the overcast rain grade. This is weather timing in the capture script, not a rendering change |
| 12–16 anim idle/run/crouch/jump | 18.0–23.7 | 21.7–39.6 % | The character poses match. The frames are brighter (lum 77–80 → 89–97) because the weather step before them had cleared further in this run |
| 12-pause-menu, 13-map-waypoint | 2.0, 11.7 | 1.4 %, 19.8 % | menu identical; the map frame's waypoint moved |

No frame showed a geometry or material regression.

## 2. Seat shots, seats-v3 → seats-v4

Data: `seats-v4/visual-diff-vs-seats-v3.json`.

- The `-side` and `-entering` frames use a fixed camera override. They are the best like-for-like
  pairs: 14 of the 16 changed by at most 12.4 %.
  - The exceptions are the police side (27 %) and the SUV side (54.6 %, lum 107 → 64). By eye
    they show the same pose, hand on the wheel, in the same place; only the exposure differs,
    because the renderer's brightness had not settled when the frame was taken.
- The `-chase` and `-exited` frames depend on where the driver steered and the camera's recovery,
  so they differ more (5.7–70 %). By eye, every `-exited` frame shows the player on screen beside
  the vehicle. That matches `seats.json`: 8 of 8 on screen, 4.28–4.43 m away.
- New in v4: `-hood` frames. See section 3.

## 3. Hood camera, after-fix-2 → seats-v4 (G15)

| Vehicle | Before (`audit/after-fix-2/veh-<id>-*-cam-hood.jpg`) | After (`screenshots/seats-v4/seat-<id>-hood.jpg`) |
|---|---|---|
| street-suv | the lower half of the frame is the inside of the cabin | the bonnet at the bottom of the frame, the road ahead |
| street-police | the inside of the roof lining and dashboard | the bonnet and headlight housings, the road |
| street-delivery | a flat brown surface fills the lower half: the inside of the body | the road from just outside the windscreen |
| street-taxi | bonnet visible (it was already acceptable) | bonnet visible, lens 0.1 m higher |
| street-truck | — | the bonnet and the road |

## 4. Vehicles on the terrain (G16)

- `docs/testing/screenshots/ground-v1/`:
  - the car on the east-edge hills (ground 0.46–0.52 m) and on the beach sand (−0.24 to −0.36 m)
  - by eye, the wheels are on the ground and the body follows the slope
- Before the fix:
  - vehicles were at y = 0 everywhere
  - after-fix-2 logged 904 samples of the driven vehicle hidden by `layer:terrain`, almost all at
    the east edge

## 5. Earlier pairs in this pass (kept for reference)

- The seated driver: `seats-v2` → `seats-v3` (the hands reach the wheel and the grips; the bike
  rider tucks). See `VEHICLE_VISIBILITY_REPORT.md`.
- LOW night: mean luminance of the lower frame 6.8 → 13.5 (out of 255) with the city-glow fill
  (`screenshots/upgraded/08-night.jpg`). It is still dark.
- Baseline → after-fix anomaly frames (`audit/baseline/anomaly-*.jpg`,
  `audit/after-fix-*/anomaly-*.jpg`): see `docs/audit/LIVE_GAMEPLAY_AUDIT.md`.

## Limits

- There is no automated pass/fail visual gate. A fixed-seed render (frozen traffic, pedestrians,
  weather and exposure) would be needed before a pixel threshold could mean anything.
- Every frame comes from one GPU (UHD 620) at LOW. MEDIUM to ULTRA were not re-captured in this
  pass.
