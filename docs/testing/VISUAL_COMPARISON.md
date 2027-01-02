# Visual comparison

All images were captured by `tools/world-capture.mjs` from the production
build, in Chrome on an Intel UHD 620 at 1600×900.

| Folder | Build | Quality |
|---|---|---|
| `screenshots/baseline/` | `main@54d2925` | HIGH (auto) |
| `screenshots/baseline-low/` | `main@54d2925` | LOW |
| `screenshots/upgraded/` | this branch | auto → LOW on this GPU |
| `screenshots/upgraded-medium/` | this branch, first hand-off | MEDIUM (forced) |
| `screenshots/v3/`, `v3-medium/` | this branch, final build | auto (LOW) and MEDIUM |
| `screenshots/v3-techniques/` | this branch, `tools/world-shot.mjs` | HIGH unless noted; each `shots-*.json` records the quality, FPS and environment of each image |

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

## Techniques: on/off pairs (`v3-techniques/`, HIGH)

Each pair is the same camera with one Settings toggle changed. These shots
run at 2–6 FPS on this GPU, so they show the look only; frame cost is in
PERFORMANCE_REPORT §3.

| Pair | What is visible |
|---|---|
| `godrays-off` / `godrays-on` (17:48) | Sun-side haze and mild light shafts toward the low sun. The effect is moderate, not dramatic. |
| `ocean-refl-off` / `ocean-refl-on` | The planar mirror adds the sky and shore reflections to the water. A first version washed the water white, because the oblique clip removed the sky dome; that was fixed before these images (sky pass first, Fresnel capped at 0.75). |
| `clouds-dome` / `clouds-marched` | The 2.5D dome against the ray-marched cumulus slab. The marched clouds have volume and lit tops, but the shapes are soft. |
| `shadows-pcf` / `shadows-pcss` | Contact-hardening penumbrae. Subtle at this distance. |
| `shore-particles-off` / `on` | A mist and spray band along the waterline. |
| `ao-off` / `ao-on` | Contact darkening at kerbs and wall bases (N8AO). |
| `dof-off` / `dof-on` | Background blur with the player in focus. |
| `mb-off` / `mb-on` | Camera-motion blur during a scripted pan at 14 m/s. |
| `bevel-off` / `bevel-on` | Lighter corners and roofline edges on the facades. Subtle. |
| `flow-off` / `flow-on` | The surf-zone normals change, but the water is animated, so a still pair does not isolate the flow map. It counts as not verified. |
| `rain-puddles` | Wet, reflective roads after rain on HIGH. |

## Other new views

| Images | What they show |
|---|---|
| `assets-car-hero-34`, `assets-car-hero-side`, `assets-car-street-pair` (MEDIUM) | The CC-BY CarConcept with its badges removed: clearcoat paint, separate wheel and tyre meshes, interior. It replaces the toy-like Kenney car for the player and two parked cars. The taxi, SUV, police car, van, trucks and motorcycle are still Kenney models. |
| `assets-person-close`, `assets-person-walkers` | Renderpeople people on the shared skeleton, blending idle → walk mocap. |
| `interior-home-interior`, `interior-cafe-interior`, `interior-studio-interior`, `interior-home-exterior` (MEDIUM) | Streamed, furnished interiors with Poly Haven CC0 furniture: sofa, armchairs, shelves, TV, dining table, bar stools, coffee cart, desks. **Limits:** flat untextured walls and floors, no ceilings, and white walls look hazy at midday. |
| `traffic-*` | Lane traffic at junctions and on the main road. |
| `ibl-noon-clear`, `ibl-noon-again`, `ibl-late-clear` | Noon lighting after the sky IBL was normalised. Before the fix, noon was veiled and about 2.3× too bright in the environment light. |
| `foam-before-*` / `foam-after-*` (MEDIUM) | Surf foam before and after the lace mask. Before, the foam was a smooth white band that read as fog lying on the water; after, it is broken into a lacy pattern with solid cores. The "after" images also show the HUD fix: the location card no longer overlaps the four-line hint box. |

## Third pass (PR #16 follow-up)

### Interiors, `v5-interiors/` (before = `before-medium-*`, after = `after-medium-*` and `after-low-*`)

Same scripted views (`tools/shots/interiors.json`) on the build before and after the interior work.

| View | Before | After |
|---|---|---|
| `home-interior`, `home-ceiling` | Flat beige floor, white untextured walls, open sky above the room | Oak boards, plaster walls, skirting, a plaster ceiling with two glowing pendant globes, a bookshelf, dining chairs, a side table and frame |
| `cafe-interior`, `cafe-night` | Box tables, flat terracotta floor; at night a dark room lit only by the pooled lights | Brick pavers, round wooden tables, an oak-and-concrete counter, industrial pendants over every table; at night the pendants glow and light the room (MEDIUM) |
| `studio-interior`, `studio-lounge` | White floor and walls, furniture only | Sealed screed floor, LED ceiling panels, a drawer cabinet, lounge chair, side table, desk lamps, a wall clock |
| `entrance-access` | A raised 14 cm entrance pad | A flush approach, threshold plate, yellow contrast strip and white manifestation bands on the glass doors |
| `home-exterior` | unchanged | unchanged (the shell and roof are the same) |

**Limits seen in these images:**
- On LOW at 6 s (`after-low-cafe-interior`), the furniture has not finished streaming in yet; only the shell shows.
- On LOW at night before the fallback fill light was added, the cafe was black apart from the lamp shades (`after-low-cafe-night.jpg` was taken on that build).
- `after-low-fill-cafe-night.jpg`, `after-low-fill-cafe-night-warm.jpg` and `after-low-fill-home-night.jpg` show the same night views on LOW with the fallback. It warms the hemisphere light while the player is inside and the light pool is empty. Both rooms are readable and warm. The cafe is still dim, and the fill light casts no pools under the pendants because it is ambient. On the UHD 620 the cafe ran at 21.6–22.5 FPS and the home at 37 FPS (`low-fill-night.json`).
- Plaster shows some scan blotching; the ceiling reads as concrete from some angles.
- The furniture is placed by hand; some items float or sink by about 1 cm.

### Vehicles, `v5-vehicles/` (MEDIUM and LOW)

Taxi and SUV, police car, van, motorcycle, pickup, box delivery truck, and
traffic, all vinish.dev models (CC BY 4.0). MEDIUM draws the close mesh,
LOW the far mesh (no cabin interior, baked materials). No Kenney vehicle
remains in the world.

### Motion capture, `v5/12…16-anim-*.jpg`

The player in idle, run, crouch idle, crouch walk and mid-jump, each driven
by its CMU clip (the browser checks record the clip weights at the same
moments).

## Honest assessment

- **Better than the first hand-off:**
  - a realistic licensed car
  - mocap people that blend between clips
  - furnished interiors you can walk into
  - lane traffic
  - planar water reflection, volumetric-light approximation, PCSS and
    ray-marched clouds on HIGH and above
  - correct noon exposure
  - lacy surf foam
- **Still clearly not photoreal:**
  - Facades are boxes with painted-on depth. The bevel is a shading
    effect, and there are no window recesses or balconies.
  - The interiors are textured and lit now, but furnished by hand with a few dozen props; no clutter, no decals, no baked light.
  - The leaf-card canopy is stylised.
  - Glass and puddles reflect only the sky IBL.
  - The ocean is Gerstner, not FFT.
- HIGH and ULTRA were only seen at 2–6 FPS on integrated graphics.
- No claim of parity with commercial open-world games is made or
  supported by these images.
