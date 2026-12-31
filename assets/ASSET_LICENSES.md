# Asset licences

Every third-party file shipped in `public/` is listed here with its source
and licence. The project ships **no** assets taken from commercial games: no
ripped or extracted game models, textures, audio, logos or branding.
Anything not listed below was created from code in this repository
(procedural geometry, shaders and canvas-painted textures).

Before adding an asset, record it here and confirm its licence allows
public, commercial, client-side delivery in a web page.

## PBR surface textures (Poly Haven, CC0)

Downloaded by `tools/fetch_pbr_textures.py` from the public Poly Haven API.
The script records the source URLs, authors and real-world scale in
`public/textures/pbr/manifest.json`. CC0 1.0 places the works in the public
domain and needs no attribution; authors are credited anyway.

| Slot | Asset | Author(s) | Licence | Files |
|---|---|---|---|---|
| `asphalt` | [Asphalt 02](https://polyhaven.com/a/asphalt_02) | Rob Tuytel | CC0 1.0 | 1K colour + 1K normal (OpenGL) + 512 px ARM |
| `sidewalk` | [Concrete Pavement](https://polyhaven.com/a/concrete_pavement) | Charlotte Baglioni | CC0 1.0 | 1K colour + 1K normal (OpenGL) + 512 px ARM |
| `grass` | [Leafy Grass](https://polyhaven.com/a/leafy_grass) | Charlotte Baglioni | CC0 1.0 | 1K colour + 1K normal (OpenGL) + 512 px ARM |
| `sand` | [Coast Sand 01](https://polyhaven.com/a/coast_sand_01) | Rob Tuytel | CC0 1.0 | 1K colour + 1K normal (OpenGL) + 512 px ARM |
| `plaster` | [Painted Plaster Wall](https://polyhaven.com/a/painted_plaster_wall) | Amal Kumar | CC0 1.0 | 1K colour + 1K normal (OpenGL) + 512 px ARM |
| `brick` | [Brick Wall 001](https://polyhaven.com/a/brick_wall_001) | Rob Tuytel, Dimitrios Savva | CC0 1.0 | 1K colour + 1K normal (OpenGL) + 512 px ARM |
| `wood_floor` | [Wood Floor](https://polyhaven.com/a/wood_floor) | Dimitrios Savva | CC0 1.0 | 1K colour + 1K normal (OpenGL) + 512 px ARM |
| `concrete` | [Concrete Floor 01](https://polyhaven.com/a/concrete_floor_01) | Rob Tuytel | CC0 1.0 | 1K colour + 1K normal (OpenGL) + 512 px ARM |
| `rock` | [Dark Rock](https://polyhaven.com/a/dark_rock) | Amal Kumar | CC0 1.0 | 1K colour + 1K normal (OpenGL) + 512 px ARM |
| `roof` | [Clay Roof Tiles](https://polyhaven.com/a/clay_roof_tiles) | Amal Kumar | CC0 1.0 | 1K colour + 1K normal (OpenGL) + 512 px ARM |
| `bark` | [Bark Brown 02](https://polyhaven.com/a/bark_brown_02) | Rob Tuytel | CC0 1.0 | 1K colour + 1K normal (OpenGL) + 512 px ARM |

Size on disk: about 6.3 MB for all 11 slots. `ARM` packs ambient
occlusion (R), roughness (G) and metalness (B). The metalness channel is
ignored for these dielectric scans.

## Realistic car (Khronos CarConcept, CC-BY 4.0)

| Field | Value |
|---|---|
| Asset | [CarConcept](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept), Khronos glTF Sample Assets |
| Authors | Eric Chadwick, Darmstadt Graphics Group GmbH (2024), from a public-domain (CC0) model by Unity Fan |
| Licence | **CC-BY 4.0** (model and textures). Attribution is given here and in the in-game credits line of the pause menu. |
| Files | `public/models/vehicles/concept-car.glb` (213k triangles, 3.1 MB), `concept-car-lod.glb` (79k, 1.7 MB), `concept-car-far.glb` (28k, no cabin, 0.7 MB) |
| Modifications | `tools/prepare-car-model.mjs`: licence-plate texture replaced with a generated plate; the Khronos and 3D Commerce **logos painted out** of the tyre sidewall texture (trademarks are not covered by CC-BY, so they are not shipped); material variants removed; meshes simplified for the two LODs; textures re-encoded to WebP; meshopt geometry compression. At runtime glass uses a reflective tint instead of transmission. |

The source download (11.7 MB) is not committed. Re-create the files with
`node tools/prepare-car-model.mjs CarConcept.glb public/models/vehicles`.

## Vehicles and legacy city props (Kenney, CC0 / MIT)

| Pack | Files | Licence |
|---|---|---|
| Kenney Car Kit | `public/models/vehicles/*.glb` (except motorcycle) | CC0, see `LICENSE-kenney-car-kit.txt` |
| Kenney Starter Kit Racing | `public/models/vehicles/motorcycle.glb` | MIT, see `LICENSE-kenney-starter-kit-racing.txt` |
| Kenney City Kit | `public/models/city/*.glb` | CC0, see `LICENSE-kenney-city-kit.txt`. **No longer rendered** (replaced by procedural buildings and trees); kept so older branches still load. |

`public/models/vehicles/Textures/colormap.png` is an 8×8 grey placeholder
created in this repository. `motorcycle.glb` references an external
texture that the source repository does not ship; the placeholder stops
the 404 seen in the baseline audit. Its materials are replaced at runtime
(`VehicleModel.tsx`).

## People (Renderpeople, free tier)

`public/models/people/{nathan,sophia}/model.glb`: Renderpeople free
models, used under the Renderpeople General Terms & Conditions. These
permit real-time use in computer games and XR. Full details and the
client-side delivery consideration are in `docs/ASSET_PIPELINE.md`
("Renderpeople asset attribution").

Conversion: the shipped FBX files embedded an unused 8K texture
(34.9 MB for both people). They were converted with FBX2glTF 0.9.7 (BSD,
run locally, not shipped) and compressed with `tools/compress-models.mjs`
(1K WebP texture, quantised meshopt geometry) to 0.9 MB in total.
Geometry, skeleton and the two motion-capture clips are unchanged. The
source FBX files moved to `assets/source/people/` so they are no longer
served to browsers. The compressed, quantised GLB is also harder to
extract than the raw FBX that used to be served.

## Generated in this repository (no third-party rights)

- Buildings: instanced boxes plus a facade shader with window grid, frames,
  storefronts, signs, cornices and night lighting
  (`src/world/city/ProceduralBuildings.tsx`).
- Trees (broadleaf, conifer, palm): procedural geometry, plus leaf and
  frond cards painted at runtime on a canvas
  (`src/world/environment/Vegetation.tsx`).
- Terrain, ocean, sky dome, clouds and rain are all shaders and geometry
  from code. The Preetham sky is the `Sky` example shipped with three.js
  (MIT).

## Not used

No Sketchfab, Mixamo, Quaternius or ambientCG assets are shipped. No
paid assets were bought.
