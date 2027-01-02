# Buildings

**Status: PARTIALLY_IMPLEMENTED.** The procedural buildings exist. The realistic architectural
reconstruction of section 8 is not implemented.

## Now (`src/world/city/ProceduralBuildings.tsx`, `buildingArchetypes.ts`)

- **Count and variety:** 52 placements from 10 archetypes (`building-type-a` … `-j`) in 4 facade
  styles (glass, concrete, brick, plaster), with flat or gable roofs. Floors are 3.3 m; the ground
  floor is 4.2 m.
- **Facades:**
  - the window grid and storefront bands are drawn in the facade shader
  - windows are lit at night (emissive, with bloom on MEDIUM and up)
  - scanned Poly Haven albedo and normal maps, with macro variation, edge wear and rain wetness
- **Rooftops:** instanced units on flat roofs and instanced roof meshes on gables.
- **Collision:** one axis-aligned box per building (`buildCityCollisionWalls`).
- **Walk-in buildings:** the office, home, cafe and studio have real geometry, floors, ceilings,
  doors, furniture and lights (`WalkableDistrict.tsx`, office modules).

## Missing against section 8

- **Facade geometry:** no modelled balconies, window frames, columns, railings, signage or
  drainage. Facade detail is shader and texture (flagged by "Do not use flat facade textures as
  the sole representation of nearby buildings").
- **Building types:** no skyscrapers, hotels, malls, hospitals, schools, factories or service
  stations.
- **LOD:** no building LOD chain; the buildings are instanced at one detail level.
- **Count:** 52, against the 500–1,000 target.
