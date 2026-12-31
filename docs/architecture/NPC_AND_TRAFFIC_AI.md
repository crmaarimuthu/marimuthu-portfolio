# NPC and traffic AI

The simulation is pure TypeScript with no three.js, so it can be unit-tested.
The React components only render poses:

| Simulation | Rendered by |
|---|---|
| `trafficNetwork.ts`, `trafficAI.ts` | `TrafficVehicles.tsx` |
| `pedestrianAI.ts` | `CityPedestrians.tsx` |

Counts come from the quality preset:

| Preset | Cars | Pedestrians |
|---|---|---|
| LOW | 3 | 4 |
| MEDIUM | 6 | 8 |
| HIGH | 9 | 12 |
| ULTRA | 12 | 16 |

## 1. Traffic

### Lane graph (`trafficNetwork.ts`)

- **Nodes**: intersections of the road centrelines (`CITY_ROADS`).
- **Lanes**: one per direction per road edge, 2 m to the right of the centreline (right-hand traffic). Each lane is trimmed to the stop line at the intersection box.
- **Turns**: quadratic Bézier connectors from every incoming lane to every outgoing lane, with no U-turns.
- **Conflicts**: `buildConflicts` marks turns that cross geometrically or share an exit lane. For example, a left turn conflicts with oncoming straight traffic, but opposing straights do not.

### Per-car step (`trafficAI.ts`)

1. **Leader.** The nearest obstacle in a 2.2 m-wide corridor along the car's path, up to 42 m ahead. It can be another car, the player (on foot or driving) or a pedestrian. So cars follow each other and yield to people and to the player.
2. **Stop line.** At a signalised node, red acts as a standing obstacle at the lane end. So does amber, if the car can still stop. Signals run on the same clock as the StreetLife lamps.
3. **Intersection reservation.**
   - A car tries to reserve its turn once it is within braking distance.
   - A conflicting reserved turn, or a full exit lane, keeps it at the line ("don't block the box").
   - Once it has a reservation it is committed, and a late amber no longer stops it.
4. **Intelligent Driver Model.** Acceleration uses `T` 1.3 s, `a` 1.6 m/s², `b` 2.4 m/s², `s0` 2.2 m and `δ` 4. It is integrated with a fixed step.
5. **Routing.** At each node the car picks a random next lane. The choice is seeded, so runs are deterministic, and U-turns are excluded.

Each car also moves an AABB collider. The player and the player's
vehicle collide with it.

## 2. Pedestrians (`pedestrianAI.ts`)

- **Sidewalk graph.** Edges are built from `CITY_SIDEWALKS`, plus zebra crossings from `CITY_CROSSWALKS`. At each node a walker picks a random next edge. It never turns straight back unless the edge is a dead end.
- **Gap acceptance.** A walker waits at the kerb until no approaching car is within 22 m. Traffic yields to anyone in the lane corridor, so a walker caught mid-road is safe.
- **Avoidance.** Neighbours and the player within 1.4 m ahead push the walker sideways (bounded by the sidewalk width) and slow it down. A blocked walker waits rather than walking through.
- **Animation.** Both Renderpeople rigs share one skeleton and swap their motion-capture clips. Every person blends idle → walk, and walkers alternate between the two variants.

## 3. Tests

Run with `npm run test`. All pass.

**Network**
- Two directed lanes per road edge, all on asphalt.
- Right-hand rule.
- Every lane leads somewhere, with no U-turns.
- Turn classification.
- Turn conflicts.

**IDM**
- Free-road acceleration saturates at the desired speed.
- Hard braking for a close stopped leader, gentle braking for a far one.

**Traffic simulation**
- 12 cars over 5 simulated minutes, with no overlap and no gridlock.
- A car stops for a pedestrian in its lane, then moves on.
- A car waits at a red light.

**Pedestrians**
- Walkers stay on sidewalks and zebras.
- The sidewalk graph is connected.
- 16 walkers over 4 minutes: no one walks through anyone, and everyone reaches somewhere.
- A walker waits at the kerb for an approaching car.
- A walker steps aside for the player.

**Browser** (`world-assert`): "traffic is moving". On LOW, 3 cars had a
mean speed of 0.7–4.5 m/s across runs. The speed varies because cars
queue at the signals.

## 4. Limits

- **Traffic**
  - No lane changes or overtaking.
  - No despawn or respawn ring: the cars stay on the fixed downtown grid.
  - Not population streaming.
- **Pedestrians**
  - No reaction to being hit, no panic or flee behaviour, and no
    conversations.
- **Vehicle models**
  - Traffic vehicles other than the realistic CarConcept are still Kenney
    low-poly models.
- **Office NPCs** (`characters/npc/*`, `navigation/*`)
  - Unchanged and pre-existing. They follow schedules on a navigation
    graph and carry dialogue from `content/portfolio` (see
    `docs/NPC_SYSTEM.md`).
