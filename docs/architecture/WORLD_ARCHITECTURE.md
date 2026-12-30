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

## Not present

- No streaming or chunk loading: the whole world is mounted at once.
- No interiors beyond the office building.
- No audio. `muted` and `masterVolume` exist in settings, but nothing
  plays sound yet.
