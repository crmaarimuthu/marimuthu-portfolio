# World architecture (`/city`)

The `/city` route is a client-only React Three Fiber scene that shows the
same portfolio content as the conventional page. That page is at `/`; it
works without WebGL and is the accessible fallback. This document
describes the code as it is on `feature/aaa-open-world-portfolio-v2`.

## Mount order

```
app/city/page.tsx
└─ world/SceneLoader.tsx        dynamic import, ssr:false
   └─ world/Scene.tsx           capability check → PortfolioFallback if no WebGL
      ├─ <Suspense fallback=ui/LoadingScreen>
      │   └─ <Canvas>           renderer flags, quality pick, settings hydrate
      │       └─ world/Experience.tsx   everything 3D (below)
      ├─ ui/CityOverlay.tsx     orientation, quality selector, travel, back link
      ├─ ui/GameHud.tsx         minimap, map, speedometer, FPS, pause/settings
      ├─ ui/Hud.tsx             key hints, prompts; VirtualJoystick + TouchLookArea on touch
      └─ WorkstationIDE / DialogueUI when active
```

`Experience.tsx` mounts the following, in this order:

1. Environment
   - `WorldEnvironment` (sky, sun, IBL, fog, clouds, time of day, weather)
   - `LightPool`
   - `Terrain`
   - `Ocean`
   - `Vegetation`
   - `Rain`
2. City
   - `CityEnvironment` (roads, kerbs, markings, lamps, landmarks)
   - `ProceduralBuildings`
   - office exterior and interior
   - street life
   - pedestrians
   - traffic
3. Player and vehicles
   - `PlayerCapsule`
   - `CityVehicles`
   - `CameraController`
   - interaction
4. Engine helpers
   - `WorldDebugBridge`
   - `DynamicResolution`
   - `PostFX`
   - `ShaderWarmup`, mounted last so it compiles the finished scene graph

## Layers

Every major layer is a named `Object3D`: `layer:sky`, `layer:clouds`,
`layer:terrain`, `layer:ocean`, `layer:vegetation`, `layer:city` and
`layer:buildings`. Because of this, tests and the cost tool can hide a
layer through `__WORLD_DEBUG__.setLayerVisible(name, visible)` without
any code changes.

## World layout (all procedural, deterministic)

| Area | Source | Notes |
|---|---|---|
| Downtown grid, office plaza | `world/city/cityLayout.ts` | `CITY_ROADS`, `CITY_SIDEWALKS`, `CITY_BUILDINGS` (rows `east-district`, `west-district`, …), `CITY_STREETLIGHTS`, `CITY_CROSSWALKS`. Bounds ±160 m. |
| Building facades | `world/city/buildingArchetypes.ts` + `ProceduralBuildings.tsx` | One instanced box per facade style. Window grid, storefronts, signs and night lighting all come from the shader. Gable houses get extruded roofs. |
| Terrain, hills, beach, seabed | `world/terrain/terrain.ts` (pure height function) + `TerrainMesh.tsx` | Radius 1400 m. The city plateau is flattened. Splat from height and slope. |
| Coast and sea | `world/environment/Ocean.tsx` | Gerstner waves damped by depth (`seabedY`). A sea wall collider stops the player. |
| Trees | `world/environment/vegetationLayout.ts` | City broadleaf, beach palms, forest clusters (fbm) and conifers above 32 m. Seeded. |

"Districts" today are rows of a single downtown grid plus the beach and
the forest ring. There is no separate harbour, industrial area or suburb
with its own content. See IMPLEMENTATION_STATUS.

## Simulation loop

- Player locomotion and vehicles run at a fixed **120 Hz** (`engine/core/fixedStep.ts`, at most 8 substeps). Rendering interpolates between steps.
- Traffic, pedestrians, wind and weather advance per frame, with `dt` clamped to 50 ms.
- Runtime singletons hold the per-frame state. React state is updated at 10 Hz at most, and only for HUD telemetry. The singletons are:
  - `playerRuntime`
  - `vehicleRuntime`
  - `environmentRuntime`
  - `performanceRuntime`

## State

| Store | Contents |
|---|---|
| `useGameStore` | pause, map open, camera modes, waypoint, driving state |
| `useSettingsStore` | key bindings (through `keyBindings.ts`), sensitivity, invert Y, FOV, graphics toggles, show FPS, day length. Persisted to `localStorage` with sanitising on load. |
| `useEnvironmentStore` | time of day, weather, frozen clock |
| `useVehicleStore`, `useCityTravelStore`, `useOfficeStore`, `useNpcStore`, `useEmbeddedStore` | pre-existing gameplay and portfolio systems |

## Portfolio content

All portfolio text comes from `src/content/portfolio/*` and
`src/config/profile.ts`. These files are unchanged on this branch. The
world reuses them in the office interior, the NPC dialogue and the HUD
panels, and nothing in the 3D layer adds content of its own.

## Streaming (`engine/streaming/`)

- **`RegionStreamer`** (pure, 3 unit tests). A region loads when the
  player comes within `loadRadius` and unloads beyond `unloadRadius`. The
  gap between the two radii stops it thrashing at the boundary.
- **`StreamedRegion`** mounts its children only while it is active, in
  their own Suspense boundary, so downloads never stall the rest of the
  world. New content stays hidden until `compileAsync` has built its
  shader programs, and `performanceRuntime.compiling` keeps the quality
  governor from reacting to the compile.
- **What streams**: the furniture and exterior props of the three
  walkable properties (home, cafe, studio), with a load radius of 45 m.
  The browser check "interior streams in near the house / out when
  leaving" covers this.
- **Measured compile time for the first stream-in**: 1.7 s on MEDIUM and
  11.7 s on HIGH (UHD 620). The compile is asynchronous, so the frame
  keeps running.
- Vegetation also has a far cull radius on LOW and MEDIUM.

## Not present

- **Streaming is partial**:
  - The city blocks, terrain, ocean, roads and traffic are always
    mounted. They are instanced and fit in memory, so nothing pages them
    in and out.
  - There are no chunked districts and no population ring.
- **Interiors**: the office building plus the three walkable properties.
  There are no other enterable buildings.
- **Audio** is procedural Web Audio (`engine/audio/`): engine, tyres,
  wind, rain, city ambience, traffic and footsteps, with volume and mute
  in the pause menu.
