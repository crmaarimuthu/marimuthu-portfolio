# Architecture (memory index)

Full authoritative doc: [`../docs/ARCHITECTURE.md`](../docs/ARCHITECTURE.md).
This file is a lookup table — find your module, jump straight to the doc + source.

| Module | Source | Doc |
|---|---|---|
| Rendering bootstrap, capability detection, quality profiles | `src/engine/core/`, `src/config/quality.ts` | `docs/PERFORMANCE.md` |
| Input (keyboard, touch and gamepad through the unified `InputManager`; rebindable keys) | `src/engine/input/` | `docs/architecture/PHYSICS_AND_CONTROLS.md`, `docs/MOBILE_CONTROLS.md` |
| Interaction targeting (doors/chairs/NPCs/vehicles) | `src/engine/interaction/` | `docs/INTERACTION_SYSTEM.md` |
| Player locomotion, collision, camera, animation state | `src/player/` | `docs/PLAYER_SYSTEM.md`, `docs/ANIMATION_SYSTEM.md` |
| Office world (layout, doors, collision, rooms/props) | `src/world/office/` | `docs/OFFICE_WORLD.md` |
| City world (roads, buildings, pedestrians, traffic) | `src/world/city/` | `docs/CITY_WORLD.md` |
| Drivable vehicles (dynamic bicycle model, fixed 120 Hz, enter/drive/exit) | `src/vehicles/` | `docs/architecture/PHYSICS_AND_CONTROLS.md` |
| NPCs (identity, 12-state state machine, workstation assignment) | `src/characters/npc/`, `src/world/office/npc/` | `docs/NPC_SYSTEM.md` |
| Teams | `src/characters/teams/` | `docs/TEAM_SYSTEM.md` |
| Navigation (zone-graph BFS pathfinding) | `src/navigation/` | `docs/NAVIGATION_SYSTEM.md` |
| NPC schedules / world clock | `src/characters/npc/schedule.ts` | `docs/NPC_SCHEDULES.md` |
| Dialogue engine + content | `src/dialogue/`, `src/content/dialogue/*.json` | `docs/DIALOGUE_SYSTEM.md` |
| Embedded firmware simulation (build/flash/board/GPIO/runtime) | `src/simulations/embedded/` | `docs/EMBEDDED_SIMULATION.md`, `docs/VIRTUAL_BOARD.md` |
| Embedded IDE overlay UI | `src/ui/workstation/` | `docs/WORKSTATION_IDE.md` |
| Portfolio content data layer (typed skills/projects/experience, 8 categories) | `src/portfolio/`, `src/content/portfolio/` | `docs/PORTFOLIO_CONTENT.md` |
| 2D portfolio landing page (Lenis scroll, Framer Motion reveals, GSAP/ScrollTrigger stats+timeline) | `src/ui/portfolio/PortfolioPage.tsx`, `src/ui/portfolio/useLenis.ts` | `docs/PORTFOLIO_CONTENT.md` |
| Hero R3F scene (PCB/chips/CAN packets/oscilloscope/bloom) — client-only-mounted behind a capability check, SVG fallback otherwise | `src/ui/portfolio/hero3d/` | `docs/PORTFOLIO_CONTENT.md` |
| HUD / loading screen / dialogue overlay | `src/ui/` | — |
| State (Zustand) | `src/state/` | see below |
| Engine choice rationale | — | `docs/ADR_001_3D_ENGINE_SELECTION.md` |
| Open-world rendering (materials, post-processing, LightPool, warm-up, dynamic resolution) | `src/engine/{materials,postprocessing,rendering,performance}/` | `docs/architecture/RENDERING_PIPELINE.md` |
| Terrain, ocean, vegetation, sky, weather | `src/world/{terrain,environment}/` | `docs/architecture/WORLD_ARCHITECTURE.md` |
| Game HUD (pause/settings, map, minimap, speedometer) | `src/ui/GameHud.tsx`, `src/state/useGameStore.ts`, `src/state/useSettingsStore.ts` | `docs/architecture/WORLD_ARCHITECTURE.md` |

## State stores (Zustand)

- `useAppStore` — quality profile, device class
- `useOfficeStore` — doors, chairs, workstation mode, current zone, interaction prompt, shared player animation state
- `useEmbeddedStore` — firmware task state machine, build/flash logs, virtual board/GPIO, achievements
- `useNpcStore` — world clock, per-NPC runtime state, workstation reservations, active dialogue session

Stores talk to each other only via explicit orchestration calls (e.g.
`useEmbeddedStore` → `useOfficeStore.requestCelebration()`), never by polling
each other's internals. Frame-by-frame locomotion state stays in R3F refs, not
Zustand (avoids per-frame React re-renders) — the one exception is seated
state (rare, shared).

## Rendering pipeline notes

- `/city` mounts `Canvas` client-only via `SceneLoader.tsx` (`next/dynamic`,
  `ssr:false`) — WebGL cannot run server-side.
- `Scene.tsx` runs `detectCapability()` once; falls back to
  `PortfolioFallback` if WebGL2 unsupported.
- `/` (landing page) is server-rendered/statically generated, unlike `/city`
  — so its hero can't use the Scene.tsx "lazy useState initializer" trick
  (that only works because Scene.tsx is never SSR'd). Instead `Hero3D` in
  `PortfolioPage.tsx` renders the static SVG circuit on both the server AND
  the first client render (hydration-safe), then swaps to the
  `next/dynamic(ssr:false)`-loaded `hero3d/HeroCanvas` in a post-mount effect
  once `detectCapability()` confirms WebGL2 + no reduced-motion. The
  `hero3d/` chunk (three.js + postprocessing, ~800KB+ raw) is confirmed via
  the built HTML to be excluded from `/`'s initial script list.
- Quality profile (LOW/MEDIUM/HIGH/ULTRA) auto-selected from device
  heuristics, overridable + persisted to `localStorage`.
- No physics engine (Rapier evaluated in ADR_001, not adopted) — collision is
  a bespoke circle-vs-AABB resolver (`world/office/collision.ts`).

**When a change touches system design** (not just a bugfix), update the
relevant `docs/*.md` file directly — this file stays a pointer table, not a
duplicate.
