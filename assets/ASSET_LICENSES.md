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
| [modern_ceiling_lamp_01](https://polyhaven.com/a/modern_ceiling_lamp_01) | James Ray Cock | 5602 | 2951 | 44 KB |
| [hanging_industrial_lamp](https://polyhaven.com/a/hanging_industrial_lamp) | Kuutti Siitonen | 9530 | 4242 | 104 KB |
| [side_table_01](https://polyhaven.com/a/side_table_01) | James Ray Cock | 2756 | 2756 | 54 KB |
| [wooden_bookshelf_worn](https://polyhaven.com/a/wooden_bookshelf_worn) | Ulan Cabanilla | 10106 | 4041 | 163 KB |
| [drawer_cabinet](https://polyhaven.com/a/drawer_cabinet) | Ulan Cabanilla | 26406 | 5280 | 115 KB |
| [wall_clock](https://polyhaven.com/a/wall_clock) | PierreB3D | 3658 | 3658 | 70 KB |
| [desk_lamp_arm_01](https://polyhaven.com/a/desk_lamp_arm_01) | Yann Kervran, Kuutti Siitonen | 25710 | 4348 | 99 KB |
| [mid_century_lounge_chair](https://polyhaven.com/a/mid_century_lounge_chair) | Kuutti Siitonen | 6148 | 4302 | 121 KB |
| [round_wooden_table_02](https://polyhaven.com/a/round_wooden_table_02) | Ulan Cabanilla | 4254 | 2552 | 103 KB |
| [painted_wooden_chair_02](https://polyhaven.com/a/painted_wooden_chair_02) | Kirill Sannikov | 1246 | 1246 | 43 KB |
| [standing_picture_frame_01](https://polyhaven.com/a/standing_picture_frame_01) | James Ray Cock | 1634 | 1634 | 38 KB |

Total: 5.3 MB for 33 models (the last 11 rows: interior detail pass,
lamps, storage and seating). Used in the three walkable properties
(`src/world/city/WalkableDistrict.tsx`) through `src/world/props/Prop.tsx`;
they are streamed (downloaded in parallel and compiled) only when the player is within 45 m.
Modification: glass that uses `KHR_materials_transmission` (wall_clock,
hanging_industrial_lamp) is replaced at load time by alpha-blended glass
(`src/world/props/propMaterials.ts`), and lamp shades get an emissive tint.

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

## Vehicles (vinish.dev, CC BY 4.0)

Every vehicle type except the concept car. Made by vinish.dev ("made in
code by vinish.dev", original designs "with no makes or logos"), licensed
**CC BY 4.0**: https://creativecommons.org/licenses/by/4.0/ . Downloaded
from the public model pages at https://vinish.dev/free-3d-models/ without
an account. Attribution is given here and in the in-game Credits tab, in
the form the site asks for: "<Title>" by vinish.dev
(https://vinish.dev/free-3d-models/), CC BY 4.0.

Checked before use: the licence plates are generic ("WRK 2101" … "WRK
2116"), the dashboard screens show generic dials, and the liveries carry
no words or company marks.

Modifications (`tools/prepare-vehicle-models.mjs`, record in
`public/models/vehicles/vinish-manifest.json`): the source's LOD1 and
LOD2 meshes are kept (LOD0, the collision hulls, the opening-part
animations and the exhaust/beam effect meshes are dropped); wheels are
renamed; untextured materials are merged and their colours baked into
vertex colour; the far mesh also loses its cabin and engine bay and all
textures; textures are re-encoded to WebP; meshopt compression.

| Game id | Model (vinish.dev title) | Source file | Close mesh | Far mesh |
|---|---|---|---|---|
| `taxi` | [Taxi Saloon](https://vinish.dev/free-3d-models/premium-work-vehicles) | `city-taxi.glb` | 56,771 tris, 32 materials, 1235 KB | 12,731 tris, 11 materials, 333 KB |
| `police` | [Patrol Saloon](https://vinish.dev/free-3d-models/premium-work-vehicles) | `police-pursuit-saloon.glb` | 51,935 tris, 36 materials, 1421 KB | 12,334 tris, 12 materials, 425 KB |
| `delivery` | [Box Truck](https://vinish.dev/free-3d-models/premium-work-vehicles) | `box-delivery-truck.glb` | 35,964 tris, 33 materials, 1156 KB | 11,141 tris, 8 materials, 333 KB |
| `suv` | [Three-row Luxury SUV](https://vinish.dev/free-3d-models/premium-vehicles) | `luxury-suv.glb` | 58,972 tris, 31 materials, 1530 KB | 14,244 tris, 9 materials, 455 KB |
| `van` | [High-roof Lounge Van](https://vinish.dev/free-3d-models/premium-vehicles) | `vip-luxury-van.glb` | 37,773 tris, 26 materials, 1079 KB | 13,875 tris, 8 materials, 387 KB |
| `truck` | [Full-size Four-door Pickup](https://vinish.dev/free-3d-models/premium-vehicles) | `luxury-crew-cab-pickup.glb` | 55,141 tris, 29 materials, 1487 KB | 14,909 tris, 8 materials, 449 KB |
| `sedan` | [Four-door Electric Fastback](https://vinish.dev/free-3d-models/premium-vehicles) | `electric-luxury-fastback.glb` | 44,978 tris, 30 materials, 1292 KB | 12,609 tris, 9 materials, 413 KB |
| `motorcycle` | [Full-fairing Sport Bike](https://vinish.dev/free-3d-models/premium-motorcycles) | `race-sport-bike.glb` | 34,357 tris, 29 materials, 990 KB | 5,151 tris, 6 materials, 257 KB |

Total 12.9 MB. The source downloads (4–10 MB each) are not
committed; re-create the files with
`node tools/prepare-vehicle-models.mjs <download-dir> public/models/vehicles`.

**Before shipping commercially**, re-read the licence on each model page:
the grant is the site's, and the site states it per category.

## Motion capture (CMU Graphics Lab Motion Capture Database)

`public/models/people/mocap/cmu-locomotion.json`: run (trial 16_35
"run/jog"), jump (16_01 "jump"), crouch walk (77_29 "creeping walk") and
crouch idle (77_34 "creep and pause"), retargeted onto the Renderpeople
rig by `tools/retarget-mocap.mjs` (world-space delta retargeting, loops
made in place and cross-faded; see docs/architecture/ASSET_PIPELINE.md).

- Source: http://mocap.cs.cmu.edu , BVH conversion by Bruce Hahne
  (cgspeed.com), taken from the mirror https://github.com/meshula/cmu-mocap .
- Licence, as stated by CMU and repeated in the conversion's READMEFIRST:
  "This data is free for use in research and commercial projects
  worldwide." The conversion adds no restrictions.
- Acknowledgement requested by CMU: "The data used in this project was
  obtained from mocap.cs.cmu.edu. The database was created with funding
  from NSF EIA-0196217." (also in the in-game Credits tab).

## Legacy city props (Kenney City Kit, CC0)

| Pack | Files | Licence |
|---|---|---|
| Kenney City Kit | `public/models/city/*.glb` | CC0, see `LICENSE-kenney-city-kit.txt`. **Not rendered** (replaced by procedural buildings and trees); kept so older branches still load. |

The Kenney Car Kit and Starter Kit Racing vehicles were removed from
`public/` in this pass: no vehicle uses them any more.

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
AI-generated models are shipped (mint.gg's generated "CC0" vehicles were
considered and rejected: single meshes with baked-in wheels, and a police
car closely resembling a real production model). No
paid assets were bought.
