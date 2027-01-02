# World reconstruction: current state and gap

**Status: NOT_IMPLEMENTED.** Phases 2–5 of the master prompt have not been started; this pass
completed Phases 0 and 1. This document records what exists, measured from the code, and what
the master prompt asks for, so the gap is explicit. The design at the end is a **proposal**, not
a description of working code. The companion documents cover districts
(`CITY_DISTRICT_ARCHITECTURE.md`), buildings (`BUILDING_ARCHITECTURE.md`) and streaming
(`WORLD_STREAMING.md`).

## What exists (measured from `src/world/city/cityLayout.ts` and `walkableLayout.ts`)

| Item | Now | Master prompt |
|---|---|---|
| Playable area | 320 m × 320 m ground; vehicles clamped to ±158 m (`CITY_BOUNDS`); a beach to z ≈ 121 m and a forest ring beyond | 8 km × 8 km (64 km²) |
| Districts | a downtown grid, the beach-front walkable strip (home, cafe, studio), the beach and the forest ring | 15 distinct districts |
| Roads | 5 road segments forming a 112 m loop and a main road, with 6 zebra crossings, signals, kerbs, markings and 21 street lights | full road graph: highways, ramps, roundabouts, bridges, tunnels, parking |
| Buildings | 52 procedural buildings from 10 archetypes (4 facade styles, flat or gable roofs) | 500–1,000 buildings of realistic architecture |
| Interiors | 4: the office HQ, riverside home, corner cafe, makers studio | at least 20 |
| Streaming | the interiors only (shell and furniture as separate regions, by distance) | complete city chunk streaming |

## Why it was not started in this pass

The master prompt orders the phases and forbids skipping them. Phase 1 (visibility, camera and
vehicle lifecycle) found defects that took the pass: G1–G8 in
`docs/audit/ALL_BUGS_AND_ROOT_CAUSES.md`, the IK reach fix and the squeezed-boom fix.

The prompt also warns against "thousands of low-quality placeholder buildings", and asks for a
production-quality reference district first (Phase 3). That needs licensed architectural kits
that are not yet in the repository; Phase 3 will need a licence review (`assets/ASSET_LICENSES.md`).

## Proposal (not implemented)

1. **Chunked world.**
   - 256 m square chunks addressed by (i, j), each generated deterministically from a world seed.
   - A quadtree over the chunks for culling and LOD selection.
   - The content of each chunk: terrain tile, road pieces, building placements, props, collision
     walls, navigation segments and spawn points.
2. **Streaming manager**, extending `src/engine/streaming/` (which already streams interiors).
   - A load ring at 1.5 chunks and an unload ring at 2.5 chunks (hysteresis).
   - Prediction from the vehicle's velocity.
   - A bounded queue of at most one chunk mount per frame, with compile (`compileAsync`) before
     reveal, as interiors do now.
   - Reference-counted assets.
   - Colliders registered before the player can reach the chunk.
3. **Floating origin.** Rebase the scene when the player passes 2 km from the origin (float32
   precision at 4 km is about 0.5 mm).
4. **Road graph.** Lane-level nodes and edges shared by the road mesher, the traffic AI (which
   already uses a lane graph) and GPS routing.
5. **Reference district first (Phase 3).** One 512 m × 512 m downtown with licensed modular
   facades, verified on the UHD 620 before any expansion.
