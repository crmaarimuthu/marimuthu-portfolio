#!/usr/bin/env node
/**
 * Downloads CC0 models from the public Poly Haven API and compresses them
 * for the city (meshopt + WebP, optional simplification).
 *
 *   node tools/fetch-polyhaven-models.mjs <scratch-dir> [id ...]
 *
 * Writes public/models/props/<id>.glb and public/models/props/manifest.json
 * (source URL, authors, licence, triangle count, size). Downloads go to the
 * scratch dir, never into public/. See assets/ASSET_LICENSES.md.
 */
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, prune, weld, simplify, resample, textureCompress, meshopt, quantize, flatten, join } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";
import fs from "node:fs";
import path from "node:path";

/** id → [simplify ratio, max texture px] (ratio 1 = keep). */
export const PROPS = {
  Sofa_01: [1, 1024],
  ArmChair_01: [1, 1024],
  modern_coffee_table_01: [1, 512],
  dining_table: [1, 1024],
  Television_01: [1, 512],
  Shelf_01: [1, 512],
  potted_plant_04: [1, 512],
  Ottoman_01: [1, 512],
  hanging_picture_frame_01: [1, 512],
  CoffeeCart_01: [0.35, 1024],
  bar_chair_round_01: [0.3, 512],
  WoodenTable_02: [1, 512],
  CashRegister_01: [0.5, 512],
  ceramic_vase_01: [1, 256],
  metal_office_desk: [1, 1024],
  modern_arm_chair_01: [0.6, 512],
  classic_laptop: [0.3, 512],
  office_notepads: [1, 256],
  steel_frame_shelves_01: [1, 512],
  metal_trash_can: [0.3, 512],
  planter_box_01: [0.6, 512],
  exterior_aircon_unit: [0.25, 512],
  // Interior detail pass: lighting fixtures, storage and seating.
  modern_ceiling_lamp_01: [0.5, 256],
  hanging_industrial_lamp: [0.4, 256],
  side_table_01: [1, 256],
  wooden_bookshelf_worn: [0.4, 512],
  drawer_cabinet: [0.2, 512],
  wall_clock: [1, 256],
  desk_lamp_arm_01: [0.15, 256],
  mid_century_lounge_chair: [0.7, 512],
  round_wooden_table_02: [0.6, 512],
  painted_wooden_chair_02: [1, 256],
  standing_picture_frame_01: [1, 256],
};

const [, , scratch, ...only] = process.argv;
if (!scratch) {
  console.error("usage: fetch-polyhaven-models.mjs <scratch-dir> [id ...]");
  process.exit(2);
}
const ids = only.length ? only : Object.keys(PROPS);
const outDir = path.join("public", "models", "props");
fs.mkdirSync(outDir, { recursive: true });
const manifestPath = path.join(outDir, "manifest.json");
const manifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, "utf8")) : {};

await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder });
const UA = { "User-Agent": "portfolio-asset-fetch/1.0" };

async function get(url) {
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return Buffer.from(await r.arrayBuffer());
}

for (const id of ids) {
  const [ratio, tex] = PROPS[id] ?? [1, 512];
  const info = JSON.parse((await get(`https://api.polyhaven.com/info/${id}`)).toString());
  const files = JSON.parse((await get(`https://api.polyhaven.com/files/${id}`)).toString());
  const g = files.gltf["1k"].gltf;
  const dir = path.join(scratch, id);
  fs.mkdirSync(dir, { recursive: true });
  const gltfPath = path.join(dir, path.basename(new URL(g.url).pathname));
  fs.writeFileSync(gltfPath, await get(g.url));
  for (const [rel, f] of Object.entries(g.include ?? {})) {
    const p = path.join(dir, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, await get(f.url));
  }
  const doc = await io.read(gltfPath);
  const steps = [dedup(), flatten(), join(), prune(), weld()];
  if (ratio < 1) steps.push(simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.004 }));
  steps.push(resample(), textureCompress({ encoder: sharp, targetFormat: "webp", resize: [tex, tex], quality: 80 }), quantize(), meshopt({ encoder: MeshoptEncoder, level: "medium" }));
  await doc.transform(...steps);
  const out = path.join(outDir, `${id}.glb`);
  await io.write(out, doc);
  const tris = doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((s, p) => s + (p.getIndices()?.getCount() ?? 0) / 3, 0);
  manifest[id] = {
    name: info.name,
    source: `https://polyhaven.com/a/${id}`,
    authors: Object.keys(info.authors ?? {}),
    licence: "CC0 1.0",
    sourceTriangles: info.polycount,
    triangles: Math.round(tris),
    kb: Math.round(fs.statSync(out).size / 1024),
    dimensionsMm: info.dimensions,
  };
  console.log(`${id}: ${manifest[id].kb} KB, ${manifest[id].triangles} tris (source ${info.polycount})`);
}
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
