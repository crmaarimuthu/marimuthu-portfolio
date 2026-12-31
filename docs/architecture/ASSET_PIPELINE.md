# Asset pipeline

Licences: see [`assets/ASSET_LICENSES.md`](../../assets/ASSET_LICENSES.md).
The older [`docs/ASSET_PIPELINE.md`](../ASSET_PIPELINE.md) describes how the
office avatars were first loaded.

## Rules

- Only CC0, CC-BY, MIT or similarly licensed assets, each recorded with
  its source, author and licence, and credited in the pause menu
  (Credits tab) where the licence asks for it.
- No models, textures or audio extracted from commercial games, no
  trademarked logos, and no paid assets.
- If an asset cannot be licensed, it is generated in code: buildings,
  roofs, trees, terrain, ocean, road markings, street lamps, the leaf
  atlas and all sound.

## Compression

| Asset | Tool | What it does | Result |
|---|---|---|---|
| Any GLB | `tools/compress-models.mjs compress` | dedup, prune, weld, optional meshoptimizer simplify, animation resample, textures to WebP capped at `--tex`, `EXT_meshopt_compression` with quantised attributes | decoded by three's `GLTFLoader` (MeshoptDecoder, `EXT_texture_webp`) |
| Realistic car | `tools/prepare-car-model.mjs` | strips the trademark badges, builds three LODs (213k / 79k / 28k triangles), then the compression above | 3.2 / 1.7 / 0.7 MB |
| Renderpeople people | FBX → GLB, then compression | the source FBX embedded unused 8K textures | 34.9 MB → 0.9 MB |
| Poly Haven furniture | `tools/fetch-polyhaven-models.mjs` | fetches 22 CC0 models, then compression | 4.5 MB in total |
| Surface textures | `tools/fetch_pbr_textures.py` | 1K Poly Haven scans, ARM packing (R = AO, G = roughness, B = metalness), JPEG | 6.3 MB |

`public/models` is now 14 MB (it was about 37 MB):

| Folder | Size |
|---|---|
| `vehicles` | 7.5 MB |
| `props` | 4.5 MB |
| `city` | 1.3 MB |
| `people` | 0.9 MB |

**Not done:** KTX2/Basis texture compression. No Basis encoder
(`toktx` or `basisu`) is installed on the build machine, and a
JavaScript encoder would add an unvetted dependency. Textures therefore
stay JPEG and WebP. They are decoded off the main thread with
`ImageBitmapLoader` and uploaded in batches during the warm-up (see
PERFORMANCE_REPORT). The `textureQualityHint` preset field still does
not select a texture resolution, and there are no 2K sets for
HIGH/ULTRA.

## Runtime loading

- **Merge by material.** `mergeModel` (shared by the car and the props)
  merges every mesh that shares a material. For the car this is about
  100 meshes → about 35 draw calls. The wheels stay separate pivots so
  the drive loop can steer and spin them.
- **Car LOD.** `THREE.LOD` uses the 213k-triangle model close up, the
  79k model at middle distance and the 28k model far away.
- **Shared animation.** Both people rigs share one skeleton: Nathan's
  walk and Sophia's idle capture are retargeted onto each other, so every
  person blends idle → walk.
- **Streaming.** Interior furniture and exterior props mount through
  `StreamedRegion` within a load radius and compile before they appear
  (see WORLD_ARCHITECTURE).

## Models in use

| Set | Licence | Used for |
|---|---|---|
| Khronos CarConcept | CC-BY 4.0 | the player's car, two street-parked cars, and part of the traffic |
| Kenney Car Kit / Starter Kit Racing | CC0 / MIT | taxi, SUV, police car, van, trucks, motorcycle, and the rest of the traffic. Still low-poly and toy-like. |
| Renderpeople "nathan", "sophia" | Renderpeople free licence | office NPCs and pedestrians |
| Poly Haven furniture (22 models) | CC0 | home, cafe and studio interiors, planters, AC units, dumpsters |
| Kenney City Kit | CC0 | not rendered (replaced by procedural buildings); the files are kept |

## Procedural assets

These are generated at load time with seeded RNGs, so they are
identical on every visit:

- building instances and facade parameters (`ProceduralBuildings`),
  including the shader edge bevel
- tree geometry and the leaf canvas atlas (`Vegetation`)
- terrain mesh and splat (`TerrainMesh`)
- road markings (`buildRoadMarkings`)
- rain and GPU particles
- all audio (Web Audio synthesis, no files)
