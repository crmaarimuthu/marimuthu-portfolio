# NPC and traffic AI

This branch **did not change** the NPC or traffic behaviour; it only
connected the counts to the quality presets. Section 1 describes what
exists; section 2 is a design for future work, and **none of it is
implemented**.

## 1. Current behaviour

### Traffic (`world/city/TrafficVehicles.tsx`, `trafficFlow.ts`)

- **Loops**: two opposing one-way loops around the main block, with corners rounded to a 3 m radius.
- **Cars**: four cars (sedan, taxi, SUV, van), each with its own cruise speed (6.5–8 m/s).
- **Signals**: `signalAspect(t, axis)` runs a fixed 28 s cycle per axis:
  - green 11 s, amber 3 s, red 14 s
  - the vertical axis is offset by 14 s
- **Stop lines**: `advanceTrafficMotion` approaches each stop line, 5.2 m before the corner, with a bounded deceleration profile, `v = √(2·8·d)`. It accelerates at 3.2 m/s² and brakes at up to 11 m/s².
- **Colliders**: each car moves an AABB collider (radius 1.35 m) that the player and the player's vehicle collide with.
- **Limits**:
  - Cars do not follow or react to the car ahead; they never meet because their offsets on the same loop are fixed.
  - Cars do not react to the player.
  - There are no lane changes, no routing and no despawn or respawn.
  - The count is `min(preset.trafficCount, 4)`.

### Pedestrians (`world/city/CityPedestrians.tsx`)

- **Walkers**: up to eight people on two closed pavement loops at 1.5 m/s, using the Renderpeople "nathan" walk clip.
- **Standers**: three standing "sophia" idle figures.
- **Limits**:
  - no avoidance of each other or of the player
  - no crossing at crosswalks
  - no reaction to cars

The count comes from `preset.pedestrianCount`.

### Office NPCs (`characters/npc/*`, `navigation/*`)

These are pre-existing and documented in `docs/NPC_SYSTEM.md` and
`docs/NPC_SCHEDULES.md`. Office NPCs follow schedules on a navigation
graph and carry portfolio dialogue taken from `content/portfolio`.

## 2. Proposed next steps (not implemented)

| Feature | Approach | Test |
|---|---|---|
| Car following | Intelligent Driver Model on each lane loop: `a = a_max[1 − (v/v0)^4 − (s*/s)^2]`, where `s*` uses the leader's gap and closing speed. The stop line becomes a virtual stationary leader. | Pure function. Two cars at a red light keep at least 2 m apart, and there are no collisions over 10 simulated minutes. |
| Yield to player | Raycast the lane ahead for the player capsule or vehicle AABB, and treat a hit as a leader. | Car stops ≥ 1.5 m from a player standing on the road. |
| Road graph | Build a lane graph from `CITY_ROADS` with turns at junctions. Cars pick a random exit, and junction occupancy is locked. | Graph connectivity test, and no deadlock in a 30 min sim. |
| Pedestrian avoidance | Reciprocal velocity obstacles (or simple steering separation) on the pavement, plus a crosswalk state machine gated by `signalAspect`. | No overlapping agents, and agents cross only on the walk phase. |
| Population streaming | Spawn and despawn within a ring around the camera, with pooled `Object3D`s and a budget from the preset. | Steady object count while driving across the map. |

For each row, the pure logic should be added to `trafficFlow.ts` or a new
`pedestrianFlow.ts` first, together with unit tests, before the
rendering components are wired up.
