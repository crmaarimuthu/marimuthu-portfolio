# World streaming

**Status: PARTIALLY_IMPLEMENTED.** Interiors stream. The city does not.

## Implemented and verified (`src/engine/streaming/`)

- `StreamedRegion` mounts a region's content when the player comes within its radius and unmounts
  it beyond the radius plus a hysteresis margin. Shaders are compiled (`compileAsync`) before the
  region is revealed.
- Each walkable property streams as two regions: the shell (finishes and ceiling, no downloads)
  at 50 m and the furniture at 45 m. A room's models download in parallel.
- Evidence:
  - unit: `streaming.test.ts`
  - browser: "interior streams in near the house", "interior streams out when leaving" and
    "interior shell streams as its own region" (40/40 in this pass)

## Not implemented

The whole city mounts at once, at 320 m × 320 m with 52 buildings.

Not yet built:

- chunk indexing or a quadtree
- predictive loading
- hierarchical LOD
- collider, navigation or NPC streaming
- persistent world state
- a floating origin

The proposal is in `WORLD_RECONSTRUCTION.md`, sections 1–3.
