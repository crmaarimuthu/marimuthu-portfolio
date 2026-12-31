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

## Furniture and street props (Poly Haven models, CC0 1.0)

Downloaded from the Poly Haven API (`https://api.polyhaven.com`) by
`tools/fetch-polyhaven-models.mjs` at the 1k texture resolution, then
compressed with `tools/compress-models.mjs` (dedup, weld, optional simplify,
WebP textures, quantisation, meshopt). Output: `public/models/props/*.glb`,
with a machine-readable record in `public/models/props/manifest.json`.
CC0 1.0 needs no attribution; authors are listed anyway and in the in-game
Credits tab. Licence: https://polyhaven.com/license

"Source polycount" is Poly Haven's published figure (it counts quads for some
models, so it can be lower than the shipped triangle count).

| Model | Author(s) | Source polycount | Shipped triangles | Size |
|---|---|---|---|---|
| [Sofa_01](https://polyhaven.com/a/Sofa_01) | Kirill Sannikov | 4101 | 4101 | 213 KB |
| [ArmChair_01](https://polyhaven.com/a/ArmChair_01) | Kirill Sannikov | 5626 | 5626 | 430 KB |
| [modern_coffee_table_01](https://polyhaven.com/a/modern_coffee_table_01) | Amin | 4504 | 4504 | 87 KB |
| [dining_table](https://polyhaven.com/a/dining_table) | Aron Łyczek | 1048 | 1048 | 365 KB |
| [Television_01](https://polyhaven.com/a/Television_01) | Gabriel Radić | 1918 | 1918 | 91 KB |
| [Shelf_01](https://polyhaven.com/a/Shelf_01) | Gabriel Radić | 182 | 182 | 79 KB |
| [potted_plant_04](https://polyhaven.com/a/potted_plant_04) | James Ray Cock | 6097 | 8929 | 198 KB |
| [Ottoman_01](https://polyhaven.com/a/Ottoman_01) | Caspian Fortune | 4240 | 4240 | 106 KB |
| [hanging_picture_frame_01](https://polyhaven.com/a/hanging_picture_frame_01) | James Ray Cock | 2586 | 2586 | 62 KB |
| [CoffeeCart_01](https://polyhaven.com/a/CoffeeCart_01) | Joe Seabuhr | 27659 | 10006 | 522 KB |
| [bar_chair_round_01](https://polyhaven.com/a/bar_chair_round_01) | Dairon Sanchez | 14373 | 14372 | 479 KB |
| [WoodenTable_02](https://polyhaven.com/a/WoodenTable_02) | Fran Calvente | 1514 | 1514 | 97 KB |
| [CashRegister_01](https://polyhaven.com/a/CashRegister_01) | Joe Seabuhr | 9927 | 4966 | 191 KB |
| [ceramic_vase_01](https://polyhaven.com/a/ceramic_vase_01) | James Ray Cock | 2548 | 10296 | 97 KB |
| [metal_office_desk](https://polyhaven.com/a/metal_office_desk) | Ulan Cabanilla | 6898 | 6898 | 199 KB |
| [modern_arm_chair_01](https://polyhaven.com/a/modern_arm_chair_01) | Vibrant Nordic | 8916 | 5348 | 140 KB |
| [classic_laptop](https://polyhaven.com/a/classic_laptop) | Arrangemonk | 14450 | 4397 | 170 KB |
| [office_notepads](https://polyhaven.com/a/office_notepads) | Ulan Cabanilla | 666 | 666 | 14 KB |
| [steel_frame_shelves_01](https://polyhaven.com/a/steel_frame_shelves_01) | James Ray Cock | 4348 | 4348 | 94 KB |
| [metal_trash_can](https://polyhaven.com/a/metal_trash_can) | GurJas Studios | 13960 | 4185 | 289 KB |
| [planter_box_01](https://polyhaven.com/a/planter_box_01) | James Ray Cock | 8094 | 4856 | 149 KB |
| [exterior_aircon_unit](https://polyhaven.com/a/exterior_aircon_unit) | Monsta3D | 18986 | 4818 | 409 KB |

Total: 4.4 MB for 22 models. Used in the three walkable
properties (`src/world/city/WalkableDistrict.tsx`) through `src/world/props/Prop.tsx`;
they are streamed (downloaded and compiled) only when the player is within 45 m.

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
