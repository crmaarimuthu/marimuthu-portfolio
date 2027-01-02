# Current world audit (baseline before `feature/aaa-open-world-portfolio-v2`)

Audit date: 2026-12-31. Baseline commit: `54d2925` (`main`, merge of PR #15
`feature/realistic-city-gameplay-v2-2026`). Branch
`feature/aaa-open-world-portfolio-v2` was created from that commit. No
force-push, rebase of shared history or merge into `main` was performed.

Every finding below comes from reading the code, running the build, or the
captures in `docs/testing/screenshots/baseline*/`. Where a number comes
from a specific tool, the tool is named.

## 1. Stack and structure

| Item | Version / fact |
|---|---|
| Framework | Next.js 16.2.10 (App Router, Turbopack), React 19.2.4 |
| 3D | three 0.185.1, @react-three/fiber 9.6.1, drei 10.7.7, @react-three/postprocessing 3.0.4 (postprocessing 6.39.3, n8ao 1.10.3) |
| State | Zustand 5 |
| Tests | Vitest 4: **318/318 passing (42 files)** at baseline |
| Routes | `/` (conventional portfolio page) and `/city` (3D world), both static |
| Quality gate at baseline | lint ✓, typecheck ✓, test ✓, build ✓ (run on this machine) |

The world mounts in `src/world/Scene.tsx` (Canvas) → `Experience.tsx`
(office building, office NPCs, city, walkable district, street life,
pedestrians, traffic, player, vehicles, camera). Layout data is pure and
unit-tested (`cityLayout.ts`, `officeLayout.ts`, `walkableLayout.ts`).

## 2. Controls: left/right mirrored (root cause found)

**Symptom:** holding D moved the player to the *left* of the screen and A to
the right. Steering was mirrored the same way while driving.

**Evidence:** `docs/testing/screenshots/baseline/02-hold-D.jpg` and
`03-hold-A.jpg`, captured by `tools/world-capture.mjs` holding each key for
700 ms in the real build.

**Root cause:** `playerMovement.ts:39` computed
`targetHeading = cameraYaw + atan2(moveX, moveY)`. In this coordinate frame
the forward vector at heading `h` is `(sin h, cos h)`, so screen-right
(forward × up) is `(−cos h, sin h)`, which is **−X at yaw 0**. Adding
`atan2(+1, 0) = +90°` rotates toward +X, which is screen-*left*. The bug
was present from the first commit (`9336903`). The unit test at
`playerMovement.test.ts:58-65` asserted the wrong direction, so the suite
"locked in" the bug. Vehicles had the same sign error: `steer: input.moveX`
fed a positive yaw rate, and an increasing heading turns left. Mouse look
(`yaw -= dx`) was correct.

Other control gaps:

- no acceleration on foot (instant speed)
- no jump or crouch
- no configurable bindings, gamepad or pause
- Esc only released the pointer lock

## 3. Camera

Third-person follow with collision (`safeCameraFraction`). There was no
first-person mode, no vehicle camera modes, no zoom, no sensitivity, invert
or FOV settings, and no reset.

## 4. Physics

- Player: kinematic 2D capsule against axis-aligned walls (`collision.ts`).
  No vertical motion.
- Vehicles: kinematic arcade model. Speed was set to zero on any collision.
  No tyre model, gears, handbrake or weight transfer. Movement was a direct
  per-frame transform update, not a fixed timestep.

## 5. Rendering and world content

- Buildings and trees were Kenney City Kit GLBs (CC0), cartoon style,
  scaled to the lot footprints.
- Flat untextured sidewalks. Roads used a 128² noise `DataTexture`.
- Each lane dash was a separate mesh (hundreds of draw calls).
- One static directional light, ambient and hemisphere lights, a drei `Sky`.
  No image-based lighting, no day/night cycle, no weather.
- `PCFSoftShadowMap` is deprecated in three r185 and silently falls back to
  PCF.
- **About 19 point lights were always in the scene:** 10 vehicle lamps at
  intensity 0, 6 house interior lights, 2 shelters and 1 landmark. In
  three.js's forward renderer every lit fragment of every standard material
  loops over all of them, even at intensity 0. This was the dominant GPU
  cost (see §6).
- Console at load: `404 Textures/colormap.png` and
  `THREE.GLTFLoader: Couldn't load texture`. `motorcycle.glb` references an
  external texture that was never shipped.

## 6. Baseline performance (Intel UHD Graphics 620, ANGLE/D3D11, 1600×900)

| Measurement | HIGH (auto-selected) | LOW |
|---|---|---|
| Draw calls / frame (median, `world-capture.mjs`) | 734 | 115 |
| Triangles / frame incl. shadow pass | ~702k | ~80k |
| FPS, headed Chrome (`world-profile.mjs`, 3 s rAF count) | 6.3 | 10 |
| FPS, headless capture | ~1 | ~0.9 |
| Main thread idle during play (CPU profile) | 42% | 79% |

Main-thread idle time at a low frame rate means the bottleneck is the
**GPU**. Dropping from HIGH to LOW removed 85% of draw calls but barely
raised the frame rate, which points to per-pixel lighting cost (the point
lights above) rather than geometry. Auto quality picked HIGH on this laptop
because the heuristic used only CPU cores and memory (8 cores) and ignored
the GPU.

Load to first frame was about 2.5–3 s.

## 7. Assets and licences

Kenney Car Kit and City Kit (CC0), Kenney Starter Kit Racing (MIT) and
Renderpeople free models are documented in `docs/ASSET_PIPELINE.md`. No
ripped or commercial game assets were found.

## 8. Reference material

The Notion page named in the brief
(`app.notion.com/p/Day-30-31-Toy-Car-to-Real-Car-12-Copy-Paste-Prompts-AI-Code-…`)
**could not be read**. The URL returns HTTP 200, but the body is only a
6-character JavaScript shell ("Notion") with no page content; it renders
client-side or needs a signed-in session. `www.notion.so/…` redirects
(307) to the same shell. Nothing from that page was used. If its content
matters, export it as Markdown and add it to the repository.

## 9. Branches

Other branches exist locally (`feature/realistic-open-world-v2`) and on the
remote (`feature/ultra-*`, `feature/city-world-hardening-2026`, and others).
This work builds only on `main@54d2925`; other branches were not merged in.
