# Asset pipeline

Licences: see [`assets/ASSET_LICENSES.md`](../../assets/ASSET_LICENSES.md).
The older [`docs/ASSET_PIPELINE.md`](../ASSET_PIPELINE.md) still describes
how the Renderpeople avatars and Kenney models are loaded.

## Rules

- Only CC0, MIT or similarly licensed assets, each recorded with its
  source and author.
- No models, textures or audio extracted from commercial games, and no
  paid assets.
- If an asset cannot be licensed, it is generated in code: buildings,
  roofs, trees, terrain, ocean, road markings, street lamps and the leaf
  atlas.

## Textures

| Step | Detail |
|---|---|
| Source | Poly Haven (CC0), 11 surface slots |
| Fetch and encode | `tools/fetch_pbr_textures.py`: downloads the 1K maps, packs ARM (R = AO, G = roughness, B = metalness, glTF order), writes JPEG, and records the source in `public/textures/pbr/manifest.json` |
| Size on disk | `public/textures` ≈ 6.3 MB |
| Runtime | `materialLibrary.ts` loads each set once. Colour is sRGB, the others linear. Anisotropy comes from the preset (2–16). |

Not done:

- KTX2/Basis GPU compression.
- Separate 2K sets for HIGH/ULTRA.

`textureQualityHint` exists in the presets but does not select a texture
resolution yet.

## Models

| Set | Path | Licence | Rendered? |
|---|---|---|---|
| Kenney Car Kit / Starter Kit Racing | `public/models/vehicles/` | CC0 / MIT | Yes: all drivable and traffic vehicles |
| Kenney City Kit | `public/models/city/` | CC0 | No: replaced by procedural buildings, files kept |
| Renderpeople "nathan", "sophia" | `public/models/people/` | Renderpeople free licence | Yes: NPCs and pedestrians |

`public/models` totals ≈ 37 MB. Meshopt or Draco compression is not
applied to these GLBs.

## Procedural assets

These are generated at load time with seeded RNGs, so they come out
identical on every visit:

- building instances and facade parameters (`ProceduralBuildings`)
- tree geometry and leaf canvas atlas (`Vegetation`)
- terrain mesh and splat (`TerrainMesh`)
- road markings (`buildRoadMarkings`)
- rain particles

Their CPU build time counts towards startup. The terrain build was cut
from 6.6 s to about 0.7 s (see PERFORMANCE_REPORT §2).
